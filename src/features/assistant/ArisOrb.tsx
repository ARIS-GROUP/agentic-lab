// Aris in the city view: an animated voice button at the bottom centre, and the conversation thread at the top right.
// One click on the button (or the space bar) to talk, a second one to send. With no agent selected, you talk to Aris
// (campus state, documentation, memory). With an agent selected in the city, the request becomes a task for it, after confirmation.
// The "Voix" tab holds the settings (microphone, voice, rules) and the test tools.
import {
  duckMedia,
  playVideos,
  screenState,
  sendImageCommand,
  sendMediaCommand,
  showImages,
  type ImageCommand,
  type ImageSet,
  type MediaCommand,
  type PlayOrder,
  type UiCommand,
} from "../../lib/ui-events";
import { VoiceListener } from "../../voice/listener";
import { faThumbsDown, faThumbsUp } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Rich } from "../../components/Rich";
import type { AgentView } from "../../core/types";
import { campusContext } from "./campusContext";
import { BANDS, drawMirrorBars, easeBands, quietBands, readBands } from "./mirrorBars";
import { studioById } from "../../core/studios";
import { addTask, type Task } from "../tasks/Tasks";
import { t } from "../../i18n";

const API = "/__agenticlab/voice";
const TURNS_KEY = "agenticlab.aris.turns.v1";
/** "0" turns the wake word off; any other value (or none) leaves it on. */
const WAKE_KEY = "agenticlab.wake.v1";
/** "0": Aris goes back to the wake word after each answer instead of listening for a follow-up. */
export const CONVERSE_KEY = "agenticlab.converse.v1";
/** What Aris says when an answer takes a moment. */
const HOLD_ON = {
  fr: ["Attends, je regarde.", "Je regarde ça.", "Une seconde, je vérifie.", "Je m'en occupe.", "Voyons ça."],
  en: ["One moment, let me check.", "Looking into it.", "Just a second.", "On it.", "Let me see."],
};
const SPEAK_KEY = "agenticlab.speakwhen.v1";
const TOLD_KEY = "agenticlab.told.v1";

type Phase = "idle" | "listening" | "transcribing" | "confirm" | "thinking" | "speaking";
const LABEL: Record<Phase, string> = {
  idle: t("Cliquer pour parler"),
  listening: t("Je t'écoute… clique pour envoyer"),
  transcribing: t("Je transcris…"),
  confirm: t("Vérifie puis envoie"),
  thinking: t("Aris réfléchit…"),
  speaking: t("Aris répond"),
};
interface Turn {
  id: number;
  you: string;
  aris: string | null;
  error: string | null;
  sources?: { studio: string; name: string }[];
  /** Id of the turn in the relay's journal: a verdict can be attached to it. */
  serverId?: string;
  verdict?: "good" | "bad";
}

async function toWav16k(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const src = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(src.duration * 16000), 16000);
  const node = off.createBufferSource();
  node.buffer = src;
  node.connect(off.destination);
  node.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([v], { type: "audio/wav" });
}

/** Colours of Aris's bars: green while the director speaks, blue while Aris answers, amber while he works. */
const EQ_COLORS: Record<Phase, [number, number, number]> = {
  idle: [90, 200, 250],
  listening: [111, 227, 196],
  transcribing: [236, 178, 90],
  confirm: [236, 178, 90],
  thinking: [236, 178, 90],
  speaking: [90, 200, 250],
};

export function ArisOrb({
  agents,
  now,
  tasks,
  ctx,
  target,
  onClearTarget,
  orbHost,
  chatHost,
  orbKind = "ring",
  floating = false,
  micMuted = false,
  onUi,
  onMove,
}: {
  /** Microphone kill switch: Aris cannot hear, but keeps answering and working. */
  micMuted?: boolean;
  /** Orders for the window ("open the browser"): carried out by the shell. */
  onUi?: (ui: UiCommand) => void;
  /** "Mets Rd 1 dans le lab Sentinel": agents (code names) sent to another lab. */
  onMove?: (move: { agents: string[]; studio: string }) => void;
  /** "core": the Aris core (home view); "ring": the circular equalizer (city view). */
  orbKind?: "core" | "ring";
  /** Chat floating over the view (home, city): no scrollbar, width follows the content. */
  floating?: boolean;
  /** Where to render the voice button (the city) and the chat (right-hand panel). The chat lives in every tab. */
  orbHost: HTMLElement | null;
  chatHost: HTMLElement | null;
  agents: AgentView[];
  now: number;
  tasks: Task[];
  ctx: Record<string, number>;
  /** Agent selected in the city: speech is addressed to it. */
  target: AgentView | null;
  onClearTarget: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  // The music is lowered while the director talks to Aris and while Aris answers.
  useEffect(() => duckMedia(phase !== "idle" && phase !== "confirm"), [phase]);
  // The conversation thread survives window reloads.
  const [turns, setTurns] = useState<Turn[]>(() => {
    try {
      // Renumbered on restore so that every turn keeps a unique number.
      return (JSON.parse(localStorage.getItem(TURNS_KEY) ?? "[]") as Turn[])
        .filter((t) => t.aris || t.error)
        .slice(-30)
        .map((t, i) => ({ ...t, id: i + 1 }));
    } catch {
      return [];
    }
  });
  const lang = useRef<"fr" | "en">("fr");
  const [draft, setDraft] = useState<{ id: number; text: string } | null>(null);
  const [micErr, setMicErr] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const micAn = useRef<AnalyserNode | null>(null);
  const outAn = useRef<AnalyserNode | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const t0 = useRef(0);
  const player = useRef<HTMLAudioElement | null>(null);
  const history = useRef<{ role: "user" | "assistant"; content: string }[]>(
    turns
      .filter((t) => t.aris)
      .slice(-8)
      .flatMap((t) => [
        { role: "user" as const, content: t.you },
        { role: "assistant" as const, content: (t.aris ?? "").slice(0, 600) },
      ]),
  );
  const core = useRef<HTMLDivElement>(null);
  const listener = useRef<VoiceListener | null>(null);
  const listenerFailed = useRef(false);
  /** True while the wake word is being listened for: the button says so. */
  const [wakeArmed, setWakeArmed] = useState(false);
  const seq = useRef(turns.length); // new turns continue after the ones that were kept
  const live = useRef({ agents, now, tasks, ctx, target, phase, micMuted });
  live.current = { agents, now, tasks, ctx, target, phase, micMuted };

  const patch = (id: number, p: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const push = (t: Turn) => {
    setTurns((list) => [...list, t].slice(-30));
  };
  useEffect(() => {
    chat.current?.scrollTo({ top: chat.current.scrollHeight });
    try {
      localStorage.setItem(TURNS_KEY, JSON.stringify(turns.slice(-30)));
    } catch {
      /* storage full */
    }
  }, [turns, draft]);

  const ensureAudio = () => {
    if (!audio.current) audio.current = new AudioContext();
    void audio.current.resume();
    return audio.current;
  };

  /** Plays one sentence of Aris; resolves when it ends, fails or is interrupted. */
  const playAudio = (what: string) =>
    new Promise<void>((resolve) => {
      const spoken = what.replace(/@\[?([\w-]+)\]?/g, (_, h: string) => h.replace(/-/g, " "));
      // Streamed playback: sound starts with the first bytes. The voice is the one configured for Aris (voix.json in Agentic Mem).
      const a = new Audio(`${API}/speak?text=${encodeURIComponent(spoken.slice(0, 1400))}&n=${Date.now()}`);
      player.current = a;
      try {
        // Aris's voice goes through an analyser: it drives the button animation while he speaks.
        const c = ensureAudio(),
          an = c.createAnalyser();
        an.fftSize = 512;
        c.createMediaElementSource(a).connect(an);
        an.connect(c.destination);
        outAn.current = an;
      } catch {
        /* without an analyser, the voice still plays */
      }
      a.onended = a.onerror = a.onpause = () => resolve();
      a.play().catch(() => resolve());
    });
  // Everything Aris says goes through one queue: a step ("je cherche sur internet") never covers the answer.
  const speech = useRef<Promise<void>>(Promise.resolve());

  /**
   * A short two-note chime the moment Aris takes a request, before any word: he heard, he is on it.
   * Synthesised on the spot (no sound file), soft enough to sit under the voice.
   */
  const chime = () => {
    try {
      const c = ensureAudio(),
        t0 = c.currentTime;
      [880, 1320].forEach((f, i) => {
        const o = c.createOscillator(),
          g = c.createGain();
        o.type = "sine";
        o.frequency.value = f;
        const at = t0 + i * 0.09;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.07, at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.connect(g).connect(c.destination);
        o.start(at);
        o.stop(at + 0.25);
      });
    } catch {
      /* no sound: the orb still shows he is thinking */
    }
  };

  /** A short spoken step while Aris works ("attends, je regarde"). Skipped once he is no longer thinking. */
  const sayStep = (what: string) => {
    speech.current = speech.current.then(() => (live.current.phase === "thinking" ? playAudio(what) : undefined));
  };

  /**
   * An answer. With `followUp`, Aris listens again right after it, without the wake word, so that the
   * conversation goes on; a silence of a few seconds ends it.
   */
  const sayAloud = async (what: string, followUp = false) => {
    speech.current = speech.current.then(async () => {
      setPhase("speaking");
      await playAudio(what);
      const l = listener.current;
      const again = followUp && !!l && !live.current.micMuted && localStorage.getItem(CONVERSE_KEY) !== "0";
      if (live.current.phase !== "speaking") return; // interrupted: the click already started listening
      if (again && l) {
        l.capture();
        setPhase("listening");
      } else setPhase("idle");
    });
    await speech.current;
  };

  /** The microphone feeds an analyser: it animates the button while the user speaks. */
  const attachMic = (s: MediaStream) => {
    stream.current = s;
    const c = ensureAudio(),
      an = c.createAnalyser();
    an.fftSize = 512;
    c.createMediaStreamSource(s).connect(an);
    micAn.current = an;
    setMicErr(null);
  };

  /**
   * The listening engine (wake word, automatic end of speech). Created once, on first use; null when its
   * models are not installed, in which case recording stays manual (click to start, click to send).
   */
  const ensureListener = async (): Promise<VoiceListener | null> => {
    if (listener.current || listenerFailed.current) return listener.current;
    try {
      const l = await VoiceListener.create(API, {
        onWake: () => {
          if (live.current.phase !== "idle") return l?.cancel();
          void fetch(`${API}/warm`, { method: "POST" }).catch(() => {});
          setPhase("listening");
        },
        onUtterance: (wav) => void answerRecording(wav),
        onEmpty: () => setPhase("idle"),
      });
      if (!l) listenerFailed.current = true;
      else if (live.current.micMuted) l.stop();
      else {
        listener.current = l;
        l.armed = l.hasWakeWord && localStorage.getItem(WAKE_KEY) !== "0";
        setWakeArmed(l.armed);
        attachMic(l.stream);
      }
    } catch (e) {
      listenerFailed.current = true;
      setMicErr(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? t("Accès au micro refusé : vérifie Réglages, Micro et écoute.")
          : t("Écoute automatique indisponible : enregistrement manuel."),
      );
    }
    return listener.current;
  };

  const startMic = async () => {
    if (stream.current) return true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      });
      attachMic(s);
      return true;
    } catch (e) {
      setMicErr(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? t("Accès au micro refusé : vérifie Réglages, Micro et écoute.")
          : t("Micro indisponible."),
      );
      return false;
    }
  };

  const talkStart = async () => {
    if (live.current.micMuted) return;
    // The language model only stays in memory for the duration of a conversation: reload it as soon as the user starts talking.
    void fetch(`${API}/warm`, { method: "POST" }).catch(() => {});
    if (live.current.phase !== "idle" && live.current.phase !== "speaking") return;
    player.current?.pause();
    // With the listening engine, the take ends on its own when the user stops speaking.
    const l = await ensureListener();
    if (l) {
      l.capture();
      return setPhase("listening");
    }
    if (!(await startMic()) || !stream.current) return;
    const r = new MediaRecorder(stream.current);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => void talkEnd(new Blob(chunks, { type: r.mimeType }), Date.now() - t0.current);
    rec.current = r;
    t0.current = Date.now();
    r.start();
    setPhase("listening");
  };
  const talkStop = () => {
    if (listener.current) return listener.current.finish();
    if (rec.current?.state === "recording") rec.current.stop();
    rec.current = null;
  };

  const talkEnd = async (raw: Blob, held: number) => {
    if (held < 350) return setPhase("idle");
    await answerRecording(await toWav16k(raw));
  };

  /** Transcribes one take, then answers it (or drafts a task when an agent is selected). */
  const answerRecording = async (wav: Blob) => {
    const id = ++seq.current;
    try {
      setPhase("transcribing");
      const r1 = await fetch(`${API}/transcribe`, { method: "POST", body: wav });
      const d1 = await r1.json();
      if (!r1.ok) throw new Error(d1.error ?? t("transcription impossible"));
      const you = String(d1.text ?? "").trim();
      if (!you) return setPhase("idle");
      lang.current = d1.lang === "en" ? "en" : "fr";
      if (live.current.target) {
        setDraft({ id, text: you });
        return setPhase("confirm");
      }
      push({ id, you, aris: null, error: null });
      setPhase("thinking");
      chime();
      // An answer that takes a moment: Aris says he is on it, unless a step of his work was already said.
      stepSaid.current = false;
      const hold = setTimeout(() => {
        const say = HOLD_ON[lang.current];
        if (!stepSaid.current && live.current.phase === "thinking") sayStep(say[id % say.length]);
      }, 650);
      history.current.push({ role: "user", content: you });
      const L = live.current;
      const r2 = await fetch(`${API}/chat`, {
        method: "POST",
        body: JSON.stringify({
          messages: history.current,
          lang: lang.current,
          screen: screenState(),
          context: campusContext(L.agents, L.now, L.tasks, L.ctx),
          agents: L.agents.map((x) => ({
            name: x.codeName,
            pseudo: x.displayName,
            sessionId: x.sessionId,
            studio: studioById(x.studio).label,
            studioId: x.studio,
          })),
        }),
      });
      clearTimeout(hold);
      const d2 = await r2.json();
      if (!r2.ok) throw new Error(d2.error ?? t("le modèle local ne répond pas"));
      history.current = [
        ...history.current,
        { role: "assistant" as const, content: String(d2.text).slice(0, 600) },
      ].slice(-20);
      patch(id, { aris: d2.text, sources: d2.sources, serverId: d2.turnId });
      if (d2.ui) onUi?.(d2.ui as UiCommand);
      // Images and YouTube: shown and played by the home panels.
      if (d2.images) {
        onUi?.({ panel: "images", open: true });
        showImages(d2.images as ImageSet);
      }
      if (d2.imageCmd) sendImageCommand(d2.imageCmd as ImageCommand);
      if (d2.move) onMove?.(d2.move as { agents: string[]; studio: string });
      if (d2.play) {
        onUi?.({ panel: "video", open: true });
        playVideos(d2.play as PlayOrder);
      }
      if (d2.media) {
        if (d2.media === "resume" || d2.media === "restart") onUi?.({ panel: "video", open: true });
        sendMediaCommand(d2.media as MediaCommand);
      }
      await sayAloud(d2.speech ?? d2.text, true); // the spoken version carries the intonation; the chat keeps the plain text
    } catch (e) {
      setTurns((t) => (t.some((x) => x.id === id) ? t : [...t, { id, you: "…", aris: null, error: null }]));
      patch(id, { error: e instanceof Error ? e.message : String(e) });
      setPhase("idle");
    }
  };

  /** Confirmed send: the request becomes a task for the selected agent. */
  const sendDraft = async () => {
    const d = draft,
      to = live.current.target;
    if (!d || !to) return;
    setDraft(null);
    push({ id: d.id, you: t("Pour {who} : {text}", { who: to.displayName, text: d.text }), aris: null, error: null });
    try {
      const task = await addTask(to, d.text);
      const ack = t("Tâche {id} ajoutée pour {who}.", { id: task.id, who: to.displayName });
      patch(d.id, { aris: ack });
      await sayAloud(ack);
    } catch (e) {
      patch(d.id, { error: e instanceof Error ? e.message : String(e) });
      setPhase("idle");
    }
  };
  const cancelDraft = () => {
    setDraft(null);
    setPhase("idle");
  };

  /** One click starts listening, a second click stops and sends. While Aris is speaking, a click interrupts him and listens. */
  // Kill switch: muting drops the take in progress and releases the microphone. Nothing else stops.
  useEffect(() => {
    if (!micMuted) return;
    if (rec.current) {
      rec.current.onstop = null;
      if (rec.current.state === "recording") rec.current.stop();
      rec.current = null;
      if (live.current.phase === "listening") setPhase("idle");
    }
    listener.current?.stop();
    listener.current = null;
    setWakeArmed(false);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    micAn.current = null;
  }, [micMuted]);

  // Wake word: the engine starts with the window (unless the microphone is muted) and listens for "Hey Aris".
  useEffect(() => {
    if (micMuted || localStorage.getItem(WAKE_KEY) === "0") return;
    void ensureListener();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- created once; the factory reads live state through refs
  }, [micMuted]);

  // Steps of Aris's work, pushed by the relay while he answers ("je cherche sur internet", "j'écris à Leader").
  const stepSaid = useRef(false);
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onStep = (d: { text?: string }) => {
      if (!d?.text || live.current.phase !== "thinking") return;
      stepSaid.current = true;
      sayStep(d.text);
    };
    hot.on("agenticlab:aris-step", onStep);
    return () => hot.off("agenticlab:aris-step", onStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sayStep reads live state through refs
  }, []);

  // While Aris transcribes, thinks or speaks, the wake word is ignored (it would hear itself).
  useEffect(() => {
    if (listener.current) listener.current.paused = phase !== "idle" && phase !== "listening";
  }, [phase]);

  /** Verdict on an answer: kept by the relay so that weak answers can be reviewed later. */
  const rate = (t: Turn, verdict: "good" | "bad") => {
    patch(t.id, { verdict });
    void fetch(`${API}/feedback`, { method: "POST", body: JSON.stringify({ id: t.serverId, verdict }) }).catch(
      () => {},
    );
  };

  const toggleTalk = () => {
    if (live.current.phase === "listening") talkStop();
    else void talkStart();
  };

  // Space bar = same toggle as the button (outside input fields)
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName);
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typing(e)) return;
      e.preventDefault();
      toggleTalk();
    };
    const up = () => {};
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      stream.current?.getTracks().forEach((t) => t.stop());
      player.current?.pause();
      if (audio.current && audio.current.state !== "closed") void audio.current.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Closed task: noted in the chat; spoken aloud only if the director ticked that case ("Voix" tab).
  useEffect(() => {
    let told: number[] = [],
      when: string[] = [];
    try {
      told = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "[]");
      when = JSON.parse(localStorage.getItem(SPEAK_KEY) ?? "[]");
    } catch {
      /* unreadable storage */
    }
    // A request made through Aris waits for its summary (a few seconds) before being announced.
    const fresh = tasks.filter(
      (tk) =>
        (tk.status === "faite" || tk.status === "bloquee") &&
        !told.includes(tk.id) &&
        !(tk.viaAris && !tk.spoken && tk.doneAt && Date.now() - tk.doneAt < 60_000),
    );
    if (!fresh.length) return;
    localStorage.setItem(TOLD_KEY, JSON.stringify([...told, ...fresh.map((tk) => tk.id)].slice(-500)));
    for (const tk of fresh.filter((x) => x.doneAt && Date.now() - x.doneAt < 120_000)) {
      // Answer to a request made through Aris: he reports it even when no box is ticked.
      if (tk.viaAris) {
        const answer = tk.spoken || tk.result.slice(0, 300);
        push({ id: ++seq.current, you: `→ ${tk.alias} : ${tk.text.slice(0, 160)}`, aris: tk.result, error: null });
        const verb =
          lang.current === "en"
            ? tk.status === "faite"
              ? "says"
              : "is blocked"
            : tk.status === "faite"
              ? "répond"
              : "est bloqué";
        if (live.current.phase === "idle") void sayAloud(`${tk.alias} ${verb} : ${answer}`).catch(() => {});
        continue;
      }
      const say =
        tk.status === "faite"
          ? t("{who} a terminé la tâche {id}.", { who: tk.alias, id: tk.id })
          : t("{who} est bloqué sur la tâche {id}.", { who: tk.alias, id: tk.id });
      push({
        id: ++seq.current,
        you: t("Tâche {id} : {text}", { id: tk.id, text: tk.text.slice(0, 120) }),
        aris: `${say} ${tk.result.slice(0, 400)}`.trim(),
        error: null,
      });
      if (when.includes(tk.status) && live.current.phase === "idle") void sayAloud(say).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  // Animation of the round button (pages other than home): Aris's mirrored bars in a dark disc, following the
  // voice (the user's while listening, Aris's while he answers); at rest they breathe gently.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      S = 230;
    cv.width = cv.height = S * dpr;
    g.scale(dpr, dpr);
    return animateBars(g, S, 46, true);
  }, [orbHost, orbKind]); // the button only exists once its slot is ready in the city view

  // The same bars inside the core of the home view.
  const coreCanvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = coreCanvas.current;
    if (!cv || orbKind !== "core") return;
    const g = cv.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      S = 200;
    cv.width = cv.height = S * dpr;
    g.scale(dpr, dpr);
    return animateBars(g, S, 0, false);
  }, [orbHost, orbKind]);

  /**
   * Draws the mirrored bars every frame: in a disc of radius `disc` (0: no disc, the core draws its own rings),
   * green while the director speaks, blue while Aris answers, a travelling wave while he thinks.
   */
  function animateBars(g: CanvasRenderingContext2D, S: number, disc: number, compact: boolean) {
    const want = new Float32Array(BANDS),
      bands = new Float32Array(BANDS),
      buf = new Uint8Array(new ArrayBuffer(1024));
    let raf = 0,
      col = [...EQ_COLORS.idle];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (ms: number) => {
      const t = ms / 1000,
        ph = live.current.phase;
      const an = ph === "listening" ? micAn.current : ph === "speaking" ? outAn.current : null;
      if (an) readBands(an, buf, want);
      else quietBands(reduce ? 0 : t, ph === "thinking" || ph === "transcribing", want);
      easeBands(bands, want);
      const target = EQ_COLORS[ph];
      col = col.map((c, i) => c + (target[i] - c) * 0.12);
      const rgb = `${col[0] | 0},${col[1] | 0},${col[2] | 0}`;
      g.clearRect(0, 0, S, S);
      const cx = S / 2;
      if (disc) {
        let energy = 0;
        for (let i = 0; i < BANDS; i++) energy += bands[i];
        energy /= BANDS;
        const halo = g.createRadialGradient(cx, cx, disc * 0.5, cx, cx, disc * 2.2);
        halo.addColorStop(0, `rgba(${rgb},${0.12 + energy * 0.5})`);
        halo.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = halo;
        g.beginPath();
        g.arc(cx, cx, disc * 2.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "rgba(13,17,22,.94)";
        g.beginPath();
        g.arc(cx, cx, disc, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = `rgba(${rgb},${0.5 + energy * 0.5})`;
        g.lineWidth = 2;
        g.stroke();
        const side = disc * 1.7;
        drawMirrorBars(g, cx - side / 2, cx - side / 2, side, bands, rgb, compact);
      } else drawMirrorBars(g, 0, 0, S, bands, rgb, compact);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }

  // Core (home view): it follows the actual sound level, the user's voice while listening, Aris's while he answers.
  useEffect(() => {
    if (orbKind !== "core" || !orbHost) return;
    let raf = 0,
      level = 0;
    const buf = new Uint8Array(128);
    const tick = () => {
      const ph = live.current.phase,
        an = ph === "listening" ? micAn.current : ph === "speaking" ? outAn.current : null;
      let v = 0;
      if (an) {
        an.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 2; i < 60; i++) sum += buf[i];
        v = Math.min(1, sum / 58 / 140);
      }
      level += (v - level) * 0.25;
      core.current?.style.setProperty("--aris-level", level.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [orbKind, orbHost]);

  // Floating chat: its width follows the content (tables included); if a table does not fit, its font shrinks.
  const [room, setRoom] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setRoom(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const cols = Math.max(
    0,
    ...turns.slice(-6).flatMap((t) =>
      (t.aris ?? "")
        .split("```")
        .filter((_, i) => i % 2 === 1)
        .flatMap((c) => c.split("\n").map((l) => l.length)),
    ),
  );
  const avail = Math.max(360, Math.min(820, room * 0.46)),
    need = cols * 7.3 + 64;
  const chatStyle = floating
    ? ({
        "--chat-w": `${Math.round(Math.max(380, Math.min(avail, need)))}px`,
        "--pre-fs": `${Math.max(8.5, Math.min(12, (avail - 64) / Math.max(1, cols) / 0.61)).toFixed(2)}px`,
        // Longest code line: lets a chat in a panel of its own (Home) fit its tables to its real width.
        "--pre-cols": `${Math.max(1, cols)}`,
      } as React.CSSProperties)
    : undefined;

  const lastTurn = turns[turns.length - 1];
  const caption =
    (phase === "thinking" || phase === "speaking" || phase === "transcribing") && lastTurn
      ? (lastTurn.aris ?? "")
          .replace(/```[\s\S]*?```/g, " ")
          .replace(/[*_#`>|]/g, "")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  const busy = phase === "transcribing" || phase === "thinking" || phase === "confirm";
  const orbLabel = micMuted
    ? t("Micro coupé")
    : phase === "idle"
      ? target
        ? t("Cliquer pour lui parler")
        : wakeArmed
          ? t("Dis « Hey Aris » ou clique")
          : t("Cliquer pour parler à Aris")
      : LABEL[phase];
  const orb =
    orbKind === "core" ? (
      <div
        className="core"
        ref={core}
        data-state={phase === "confirm" ? "thinking" : phase}
        data-reactive={phase === "listening" || phase === "speaking" ? "full" : undefined}
      >
        {caption && (
          <div className="core-caption" aria-live="polite">
            <div className="caption-speaker">
              <span className="caption-dot" />
              ARIS
            </div>
            <p className="caption-text" data-long={caption.length > 120 || undefined}>
              {caption.length > 180 ? `${caption.slice(0, 179)}…` : caption}
            </p>
          </div>
        )}
        {target && (
          <button className="orb-to" onClick={onClearTarget} title={t("Revenir à Aris")}>
            {t("à")} <b>{target.displayName}</b> ✕
          </button>
        )}
        <button
          className="core-button"
          disabled={busy || micMuted}
          onClick={toggleTalk}
          aria-pressed={phase === "listening"}
          aria-label={orbLabel}
          title={orbLabel}
        >
          <svg viewBox="0 0 200 200" className="core-svg" aria-hidden>
            <defs>
              <radialGradient id="core-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--core-color)" stopOpacity="0.35" />
                <stop offset="60%" stopColor="var(--core-color)" stopOpacity="0.06" />
                <stop offset="100%" stopColor="var(--core-color)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="100" cy="100" r="98" fill="url(#core-glow)" className="core-halo" />
            <circle cx="100" cy="100" r="74" className="core-ring core-ring-outer" />
            <circle cx="100" cy="100" r="60" className="core-ring core-ring-arc" />
          </svg>
          <canvas ref={coreCanvas} className="core-eq" aria-hidden />
        </button>
        <div className="core-label">{orbLabel}</div>
      </div>
    ) : (
      <div className="orb" data-phase={phase}>
        {target && (
          <button className="orb-to" onClick={onClearTarget} title={t("Revenir à Aris")}>
            {t("à")} <b>{target.displayName}</b> ✕
          </button>
        )}
        <button
          className="orb-btn"
          disabled={busy || micMuted}
          onClick={toggleTalk}
          aria-pressed={phase === "listening"}
          aria-label={orbLabel}
        >
          <canvas ref={canvas} />
        </button>
        <span className="orb-label">{orbLabel}</span>
      </div>
    );
  const chatUi = (
    <div className="chat" data-phase={phase} data-floating={floating || undefined} style={chatStyle}>
      <div className="chat-msgs" ref={chat}>
        {turns.map((turn) => (
          <div key={turn.id} className="chat-turn">
            <div className="msg" data-role="user">
              <div className="msg-body">{turn.you}</div>
            </div>
            <div
              className="msg"
              data-role="assistant"
              data-status={turn.error ? "error" : turn.aris ? "complete" : "pending"}
            >
              <div className="msg-body">
                {turn.error ? (
                  turn.error
                ) : turn.aris ? (
                  <Rich text={turn.aris} />
                ) : (
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
              {!!turn.sources?.length && (
                <div className="msg-sources">
                  {[...new Set(turn.sources.map((s) => s.name))].map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                </div>
              )}
              {turn.serverId && (
                <div className="msg-verdict" data-set={turn.verdict}>
                  <button
                    aria-pressed={turn.verdict === "good"}
                    title={t("Bonne réponse")}
                    aria-label={t("Bonne réponse")}
                    onClick={() => rate(turn, "good")}
                  >
                    <FontAwesomeIcon icon={faThumbsUp} />
                  </button>
                  <button
                    aria-pressed={turn.verdict === "bad"}
                    title={t("Mauvaise réponse")}
                    aria-label={t("Mauvaise réponse")}
                    onClick={() => rate(turn, "bad")}
                  >
                    <FontAwesomeIcon icon={faThumbsDown} />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
        {micErr && <p className="v-err">{micErr}</p>}
        {draft && (
          <div className="draft">
            <span className="cap">
              {target
                ? t("Tâche pour {who}, vérifie avant d'envoyer", { who: target.displayName })
                : t("Tâche pour l'agent, vérifie avant d'envoyer")}
            </span>
            <textarea
              autoFocus
              rows={3}
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendDraft();
                }
                if (e.key === "Escape") cancelDraft();
              }}
              aria-label={t("Tâche à envoyer")}
            />
            <div className="v-line">
              <button className="tool on" onClick={() => void sendDraft()} disabled={!draft.text.trim()}>
                {t("Envoyer")}
              </button>
              <button className="tool" onClick={cancelDraft}>
                {t("Annuler")}
              </button>
            </div>
          </div>
        )}
      </div>
      {target && (
        <div className="chat-state">
          <span className="led" />
          {t("Destinataire : {who}", { who: target.displayName })}
        </div>
      )}
    </div>
  );
  return (
    <>
      {orbHost && createPortal(orb, orbHost)}
      {chatHost && createPortal(chatUi, chatHost)}
    </>
  );
}
