// "Voix" tab: check the microphone, the transcription and the voices without leaving the application.
// Every test is triggered here by the user; nothing starts on its own.
import { useEffect, useRef, useState } from "react";
import type { AgentView } from "../../core/types";
import { STATUS_LABEL, fmtAgo } from "../../core/agents";
import { ALL_STUDIOS, jobById } from "../../core/studios";
import { t as tr } from "../../i18n";
import { TaskPanel, TASK_LABEL, addTask, type Task } from "../tasks/Tasks";

const API = "/__agenticlab/voice";
const REC_SECONDS = 5;
const DEFAULT_TEXT = "Bonjour. Le campus compte quatre agents, dont un occupé. Un agent attend ta décision.";

interface Status {
  aris: string;
  whisper: { present: boolean; running: boolean };
  piper: { present: boolean; voices: string[] };
  ollama: string[] | null;
  elevenlabs: { key: boolean };
}
interface Take {
  id: number;
  url: string;
  text: string | null;
  ms: number | null;
  cold: boolean;
  error: string | null;
  peakDb: number;
}

/** Resamples to 16 kHz mono and encodes as 16-bit WAV: the format Whisper expects. */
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
  const buf = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  buf.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, 16000, true);
  buf.setUint32(28, 32000, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  str(36, "data");
  buf.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

const VOICE_KEY = "agenticlab.voice.v1";
const SPEAK_KEY = "agenticlab.speakwhen.v1"; // conditions under which Aris speaks unprompted
/** Aris only speaks unprompted in the cases ticked here. Default: never. He always answers when spoken to. */
const SPEAK_WHEN = [
  { id: "bloquee", label: tr("Une tâche est bloquée") },
  { id: "faite", label: tr("Une tâche est terminée") },
] as const;
type SpeakWhen = (typeof SPEAK_WHEN)[number]["id"];
const TOLD_KEY = "agenticlab.told.v1"; // tasks already announced aloud
type Phase = "idle" | "listening" | "transcribing" | "confirm" | "sending" | "waiting" | "thinking" | "speaking";
const PHASE_LABEL: Record<Phase, string> = {
  idle: tr("Maintiens le bouton (ou la barre d'espace) et parle"),
  listening: tr("Je t'écoute… relâche quand tu as fini"),
  transcribing: tr("Je transcris…"),
  confirm: tr("Vérifie le texte, puis envoie (Entrée) ou annule (Échap)"),
  sending: tr("Je transmets à l'agent…"),
  waiting: tr("L'agent travaille… sa réponse te sera lue"),
  thinking: tr("Aris réfléchit…"),
  speaking: tr("Aris répond"),
};
interface Turn {
  id: number;
  you: string;
  aris: string | null;
  error: string | null;
  sttMs: number | null;
  llmMs: number | null;
  ttsMs: number | null;
  /** Documents in which Aris found his answer (local search). */
  sources?: { studio: string; name: string; title: string }[];
}

/** Actual campus state, in plain text: this is all Aris knows. */
function campusContext(agents: AgentView[], now: number, tasks: Task[], ctx: Record<string, number>) {
  const open = tasks.filter((t) => t.status !== "faite").slice(-15);
  const done = tasks.filter((t) => t.status === "faite").slice(-5);
  const line = (t: Task) =>
    `- tâche ${t.id} pour ${t.alias} : ${TASK_LABEL[t.status].toLowerCase()} : ${t.text.slice(0, 140)}${t.status === "faite" && t.result ? ` → ${t.result.slice(0, 200)}` : ""}`;
  const todo = `TÂCHES : ${open.length} en cours ou en file, ${tasks.length - open.length} faites.\n${[...open, ...done].map(line).join("\n") || "(aucune)"}`;
  return (
    todo +
    "\n\n" +
    ALL_STUDIOS.map((st) => {
      const mine = agents.filter((a) => a.studio === st.id);
      if (!mine.length) return st.id === "other" ? "" : `${st.label} (${st.tagline}) : aucun agent.`;
      const n = (s: AgentView["status"]) => mine.filter((a) => a.status === s).length;
      return [
        `${st.label} (${st.tagline}) : ${mine.length} agent${mine.length > 1 ? "s" : ""}, ${n("busy")} occupé${n("busy") > 1 ? "s" : ""}, ${n("waiting")} en attente de réponse, ${n("idle")} disponible${n("idle") > 1 ? "s" : ""}.`,
        ...mine.map(
          (a) =>
            `- ${a.displayName} (${jobById(a.job).label}${a.shared ? ", partagé" : ""}) : ${STATUS_LABEL[a.status].toLowerCase()} depuis ${fmtAgo(a.session.statusSince, now)}${(ctx[a.sessionId] ?? 0) >= 0.8 ? `, contexte rempli à ${Math.round(ctx[a.sessionId] * 100)} % : mieux vaut ne pas lui donner de nouvelle tâche avant qu'il le compacte` : ""}`,
        ),
      ].join("\n");
    })
      .filter(Boolean)
      .join("\n")
  );
}

const fmtDb = (db: number) => (db <= -90 ? tr("silence") : `${db.toFixed(0)} dB`);

export function VoicePanel({
  agents,
  now,
  tasks,
  ctx,
}: {
  agents: AgentView[];
  now: number;
  tasks: Task[];
  ctx: Record<string, number>;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [recLeft, setRecLeft] = useState(0);
  const [takes, setTakes] = useState<Take[]>([]);
  const [text, setText] = useState(DEFAULT_TEXT);
  const [voice, setVoiceRaw] = useState(() => localStorage.getItem(VOICE_KEY) ?? "");
  const setVoice = (v: string | ((p: string) => string)) =>
    setVoiceRaw((p) => {
      const next = typeof v === "function" ? v(p) : v;
      if (next) {
        localStorage.setItem(VOICE_KEY, next);
        void fetch(`${API}/voice-pref`, { method: "POST", body: JSON.stringify({ voice: next }) }).catch(() => {});
      }
      return next;
    });
  const [speakWhen, setSpeakWhen] = useState<SpeakWhen[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(SPEAK_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const toggleSpeak = (id: SpeakWhen) =>
    setSpeakWhen((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      localStorage.setItem(SPEAK_KEY, JSON.stringify(next));
      return next;
    });
  const [phase, setPhase] = useState<Phase>("idle");
  const [turns, setTurns] = useState<Turn[]>([]);
  const talkRec = useRef<MediaRecorder | null>(null);
  const talkT0 = useRef(0);
  const player = useRef<HTMLAudioElement | null>(null);
  const history = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
  const [mem, setMem] = useState<{
    dir: string;
    rules: string;
    memory: string;
    docsIndex: boolean;
    dirty: boolean;
  } | null>(null);
  const loadMem = async () => {
    try {
      setMem({ ...(await (await fetch(`${API}/memory`)).json()), dirty: false });
    } catch {
      /* relay stopped: already reported under "Moteurs" */
    }
  };
  const saveMem = async () => {
    if (!mem) return;
    const r = await fetch(`${API}/memory`, {
      method: "POST",
      body: JSON.stringify({ rules: mem.rules, memory: mem.memory }),
    });
    if (r.ok) setMem({ ...(await r.json()), dirty: false });
  };
  const [target, setTarget] = useState(""); // "" = Aris; otherwise an agent's key
  const [draft, setDraft] = useState<{ id: number; text: string; sttMs: number } | null>(null);
  const live = useRef({
    agents,
    now,
    voice: "",
    phase: "idle" as Phase,
    target: "",
    tasks,
    speakWhen: [] as SpeakWhen[],
    ctx,
  });
  const [eleven, setEleven] = useState<{ id: string; name: string }[]>([]);
  const [elevenErr, setElevenErr] = useState<string | null>(null);
  const [speak, setSpeak] = useState<{ busy: boolean; ms: number | null; error: string | null; url: string | null }>({
    busy: false,
    ms: null,
    error: null,
    url: null,
  });

  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const bar = useRef<HTMLDivElement>(null);
  const peakEl = useRef<HTMLSpanElement>(null);
  const peak = useRef(-100);
  const takePeak = useRef(-100);
  const seq = useRef(0);

  live.current = { agents, now, voice, phase, target, tasks, speakWhen, ctx };
  const targetAgent = agents.find((a) => a.key === target) ?? null;

  /** Requests the speech from the relay and plays it; returns the generation time. */
  const sayAloud = async (what: string) => {
    const v = live.current.voice;
    const cut = v.indexOf(":");
    const spoken = what.replace(/@\[?([\w-]+)\]?/g, (_, h: string) => h.replace(/-/g, " "));
    const r = await fetch(`${API}/speak`, {
      method: "POST",
      body: JSON.stringify({ text: spoken, provider: v.slice(0, cut), voice: v.slice(cut + 1) }),
    });
    if (!r.ok) throw new Error((await r.json()).error ?? tr("voix indisponible"));
    const a = new Audio(URL.createObjectURL(await r.blob()));
    player.current = a;
    a.onended = () => setPhase((p) => (p === "speaking" ? "idle" : p));
    setPhase("speaking");
    void a.play();
    return Number(r.headers.get("X-Synth-Ms"));
  };

  /** Press: interrupt Aris if he is speaking, and listen. */
  const talkStart = async () => {
    if (live.current.phase !== "idle" && live.current.phase !== "speaking") return;
    player.current?.pause();
    if (!stream.current) await startMic();
    if (!stream.current) return;
    const rec = new MediaRecorder(stream.current);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => void talkEnd(new Blob(chunks, { type: rec.mimeType }), Date.now() - talkT0.current);
    talkRec.current = rec;
    talkT0.current = Date.now();
    rec.start();
    setPhase("listening");
  };
  const talkStop = () => {
    if (talkRec.current?.state === "recording") talkRec.current.stop();
    talkRec.current = null;
  };

  /** Release: transcription, local model answer, then speech. */
  const talkEnd = async (raw: Blob, heldMs: number) => {
    if (heldMs < 350) return setPhase("idle"); // press too short: nothing to transcribe
    const id = ++seq.current;
    const patch = (p: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)));
    try {
      setPhase("transcribing");
      const r1 = await fetch(`${API}/transcribe`, { method: "POST", body: await toWav16k(raw) });
      const d1 = await r1.json();
      if (!r1.ok) throw new Error(d1.error ?? tr("transcription impossible"));
      const you = String(d1.text ?? "").trim();
      if (!you) return setPhase("idle");
      if (live.current.target) {
        // Message for an agent: show the text and wait for confirmation before sending anything.
        setDraft({ id, text: you, sttMs: d1.ms });
        return setPhase("confirm");
      }
      setTurns((t) => [{ id, you, aris: null, error: null, sttMs: d1.ms, llmMs: null, ttsMs: null }, ...t].slice(0, 8));
      setPhase("thinking");
      history.current.push({ role: "user", content: you });
      const r2 = await fetch(`${API}/chat`, {
        method: "POST",
        body: JSON.stringify({
          messages: history.current,
          context: campusContext(live.current.agents, live.current.now, live.current.tasks, live.current.ctx),
        }),
      });
      const d2 = await r2.json();
      if (!r2.ok) throw new Error(d2.error ?? tr("le modèle local ne répond pas"));
      if (d2.saved) void loadMem(); // "retiens que…" / "nouvelle règle…": the displayed list follows
      history.current.push({ role: "assistant", content: d2.text });
      history.current = history.current.slice(-12);
      patch({ aris: d2.text, llmMs: d2.ms, sources: d2.sources });
      patch({ ttsMs: await sayAloud(d2.text) });
    } catch (e) {
      setTurns((t) =>
        t.some((x) => x.id === id)
          ? t
          : [{ id, you: "…", aris: null, error: null, sttMs: null, llmMs: null, ttsMs: null }, ...t],
      );
      patch({ error: e instanceof Error ? e.message : String(e) });
      setPhase("idle");
    }
  };

  /** Confirmed send: the request immediately becomes a task in the list. The agent handles it as soon as it is free. */
  const sendDraft = async () => {
    const d = draft,
      to = live.current.agents.find((a) => a.key === live.current.target);
    if (!d || !to) return;
    setDraft(null);
    const patch = (p: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === d.id ? { ...x, ...p } : x)));
    setTurns((t) =>
      [
        {
          id: d.id,
          you: tr("→ {name} : {text}", { name: to.displayName, text: d.text }),
          aris: null,
          error: null,
          sttMs: d.sttMs,
          llmMs: null,
          ttsMs: null,
        },
        ...t,
      ].slice(0, 8),
    );
    try {
      const task = await addTask(to, d.text);
      const ack = tr("Tâche {id} ajoutée pour {name}.", { id: task.id, name: to.displayName });
      patch({ aris: ack, llmMs: 0 });
      patch({ ttsMs: await sayAloud(ack) });
    } catch (e) {
      patch({ error: e instanceof Error ? e.message : String(e) });
      setPhase("idle");
    }
  };
  const cancelDraft = () => {
    setDraft(null);
    setPhase("idle");
  };

  // A task was just closed: Aris announces it, summarizing the result if it is long.
  useEffect(() => {
    // A task is announced only once, and only if it was just closed (less than 2 minutes ago).
    // Past announcements are remembered across application restarts: nothing is replayed on reopening.
    let told: number[] = [];
    try {
      told = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "[]");
    } catch {
      /* unreadable storage: start from scratch */
    }
    const fresh = tasks.filter((t) => (t.status === "faite" || t.status === "bloquee") && !told.includes(t.id));
    if (!fresh.length) return;
    localStorage.setItem(TOLD_KEY, JSON.stringify([...told, ...fresh.map((t) => t.id)].slice(-500)));
    // Aris only speaks up for the cases the director ticked.
    const recent = fresh.filter(
      (t) => t.doneAt && Date.now() - t.doneAt < 120_000 && live.current.speakWhen.includes(t.status as SpeakWhen),
    );
    fresh.length = 0;
    fresh.push(...recent);
    const t = fresh[0];
    if (!t || !live.current.voice || live.current.phase === "listening") return;
    void (async () => {
      const head =
        t.status === "faite"
          ? tr("{alias} a terminé la tâche {id}.", { alias: t.alias, id: t.id })
          : tr("{alias} est bloqué sur la tâche {id}.", { alias: t.alias, id: t.id });
      let body = t.result.trim();
      const id = ++seq.current;
      try {
        if (body.length > 300) {
          const r = await fetch(`${API}/chat`, {
            method: "POST",
            body: JSON.stringify({
              context: "(sans objet)",
              messages: [
                {
                  role: "user",
                  content: `Voici le compte rendu de l'agent ${t.alias} pour la tâche « ${t.text.slice(0, 300)} ». Résume-le pour l'oral en deux phrases, sans rien inventer, en gardant les chiffres et ce qui attend une décision du directeur :\n\n${body.slice(0, 5000)}`,
                },
              ],
            }),
          });
          const d = await r.json();
          body = r.ok && d.text ? d.text : body.slice(0, 300);
        }
        const say = `${head} ${body}`.trim();
        setTurns((x) =>
          [
            {
              id,
              you: tr("Tâche {id} : {text}", { id: t.id, text: t.text.slice(0, 120) }),
              aris: say,
              error: null,
              sttMs: null,
              llmMs: 0,
              ttsMs: null,
            },
            ...x,
          ].slice(0, 8),
        );
        await sayAloud(say);
      } catch {
        /* the spoken announcement is a convenience: the list already shows the result */
      }
    })();
  }, [tasks]);

  // Space bar = talk button (outside input fields)
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName);
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || typing(e)) return;
      e.preventDefault();
      void talkStart();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e)) talkStop();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once; the handler reads live state through refs
  }, []);

  const refresh = async () => {
    try {
      const s: Status = await (await fetch(`${API}/status`)).json();
      setStatus(s);
      setStatusErr(null);
      setVoice((v) => v || (s.piper.voices[0] ? `piper:${s.piper.voices[0]}` : ""));
      if (s.elevenlabs.key) {
        const r = await fetch(`${API}/eleven-voices`);
        const d = await r.json();
        setEleven(r.ok ? d : []);
        setElevenErr(
          r.ok
            ? null
            : /voices_read/.test(d.error ?? "")
              ? tr(
                  "Ta clé est valide, mais elle n'a pas le droit de lire tes voix. Sur ElevenLabs, modifie la clé et active la permission « Voices : Read », puis clique Actualiser.",
                )
              : (d.error ?? tr("ElevenLabs ne répond pas")),
        );
      } else {
        setEleven([]);
        setElevenErr(null);
      }
    } catch {
      setStatusErr(tr("Le relais vocal local ne répond pas."));
    }
  };

  const stopMic = () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audioCtx.current?.close();
    audioCtx.current = null;
    setMicOn(false);
  };

  useEffect(() => {
    void refresh();
    void loadMem();
    return stopMic;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once; the handler reads live state through refs
  }, []);

  const startMic = async (id = deviceId) => {
    stopMic();
    setMicErr(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: id ? { exact: id } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      stream.current = s;
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput"));
      setDeviceId(s.getAudioTracks()[0]?.getSettings().deviceId ?? id);
      const ctx = new AudioContext();
      audioCtx.current = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      ctx.createMediaStreamSource(s).connect(an);
      const data = new Float32Array(an.fftSize);
      const loop = () => {
        an.getFloatTimeDomainData(data);
        let sum = 0,
          max = 0;
        for (const v of data) {
          sum += v * v;
          max = Math.max(max, Math.abs(v));
        }
        const db = 20 * Math.log10(Math.sqrt(sum / data.length) || 1e-5);
        const pk = 20 * Math.log10(max || 1e-5);
        peak.current = Math.max(pk, peak.current - 0.4);
        takePeak.current = Math.max(takePeak.current, pk);
        if (bar.current) {
          bar.current.style.width = `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`;
          bar.current.dataset.level = pk > -1 ? "clip" : db > -12 ? "hot" : db > -40 ? "ok" : "low";
        }
        if (peakEl.current) peakEl.current.textContent = tr("crête {db}", { db: fmtDb(peak.current) });
        raf.current = requestAnimationFrame(loop);
      };
      loop();
      setMicOn(true);
    } catch (e) {
      setMicErr(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? tr("Accès au micro refusé. Autorise-le dans la demande qui s'affiche, puis réessaie.")
          : tr("Micro indisponible : {error}", { error: e instanceof Error ? e.message : String(e) }),
      );
    }
  };

  const record = () => {
    if (!stream.current || recLeft) return;
    const rec = new MediaRecorder(stream.current);
    const chunks: Blob[] = [];
    takePeak.current = -100;
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      const raw = new Blob(chunks, { type: rec.mimeType });
      const id = ++seq.current;
      const take: Take = {
        id,
        url: URL.createObjectURL(raw),
        text: null,
        ms: null,
        cold: false,
        error: null,
        peakDb: takePeak.current,
      };
      setTakes((t) => [take, ...t].slice(0, 3));
      const patch = (p: Partial<Take>) => setTakes((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)));
      try {
        const r = await fetch(`${API}/transcribe`, { method: "POST", body: await toWav16k(raw) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? tr("échec"));
        patch({ text: d.text || tr("(rien entendu)"), ms: d.ms, cold: d.cold });
      } catch (e) {
        patch({ error: e instanceof Error ? e.message : String(e) });
      }
    };
    rec.start();
    setRecLeft(REC_SECONDS);
    const timer = setInterval(() => {
      setRecLeft((n) => {
        if (n <= 1) {
          clearInterval(timer);
          rec.stop();
          return 0;
        }
        return n - 1;
      });
    }, 1000);
  };

  const listen = async () => {
    if (!voice || speak.busy) return;
    setSpeak({ busy: true, ms: null, error: null, url: null });
    const [provider, id] = [voice.slice(0, voice.indexOf(":")), voice.slice(voice.indexOf(":") + 1)];
    try {
      const r = await fetch(`${API}/speak`, { method: "POST", body: JSON.stringify({ text, voice: id, provider }) });
      if (!r.ok) throw new Error((await r.json()).error ?? tr("échec"));
      const url = URL.createObjectURL(await r.blob());
      setSpeak({ busy: false, ms: Number(r.headers.get("X-Synth-Ms")), error: null, url });
      void new Audio(url).play();
    } catch (e) {
      setSpeak({ busy: false, ms: null, error: e instanceof Error ? e.message : String(e), url: null });
    }
  };

  const Row = ({ label, ok, children }: { label: string; ok: boolean | null; children: React.ReactNode }) => (
    <div className="v-row">
      <span className="sq" style={{ background: ok === null ? "var(--text-3)" : ok ? "var(--green)" : "var(--red)" }} />
      <span className="v-label">{label}</span>
      <span className="v-val">{children}</span>
    </div>
  );

  return (
    <main className="voice">
      <section className="panel talk" data-phase={phase}>
        <header className="panel-h">
          <h2 className="cap">{tr("Parler à Aris")}</h2>
          <span className="dim">
            {tr("interlocuteur local · connaît l'état de tes {n} agents", { n: agents.length })}
          </span>
        </header>
        <div className="v-body">
          <div className="v-line">
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              disabled={phase !== "idle" && phase !== "speaking"}
              aria-label={tr("À qui parler")}
            >
              <option value="">{tr("Aris : état du campus (local, immédiat)")}</option>
              {ALL_STUDIOS.map((st) => {
                const mine = agents.filter((a) => a.studio === st.id);
                return mine.length ? (
                  <optgroup key={st.id} label={st.label}>
                    {mine.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.displayName} · {jobById(a.job).label} ({STATUS_LABEL[a.status].toLowerCase()})
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </div>
          {targetAgent && (
            <p className="foot">
              {tr(
                "Après ta confirmation, ta demande devient une tâche pour {name}. Tu peux enchaîner : Aris t'annonce chaque tâche terminée.",
                { name: targetAgent.displayName },
              )}
            </p>
          )}
          <div className="talk-row">
            <button
              className="ptt"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                void talkStart();
              }}
              onPointerUp={talkStop}
              onPointerCancel={talkStop}
              disabled={!voice || (phase !== "idle" && phase !== "speaking" && phase !== "listening")}
              aria-label={tr("Maintenir pour parler à Aris")}
            >
              <span className="ptt-dot" />
              {phase === "listening"
                ? tr("Relâche pour envoyer")
                : phase === "speaking"
                  ? tr("Couper et parler")
                  : tr("Maintenir pour parler")}
            </button>
            <p className="talk-state">{PHASE_LABEL[phase]}</p>
          </div>
          {draft && (
            <div className="draft">
              <textarea
                autoFocus
                value={draft.text}
                rows={2}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendDraft();
                  }
                  if (e.key === "Escape") cancelDraft();
                }}
                aria-label={tr("Message à envoyer")}
              />
              <div className="v-line">
                <button className="tool on" onClick={() => void sendDraft()} disabled={!draft.text.trim()}>
                  {targetAgent ? tr("Envoyer à {name}", { name: targetAgent.displayName }) : tr("Envoyer à l'agent")}
                </button>
                <button className="tool" onClick={cancelDraft}>
                  {tr("Annuler")}
                </button>
              </div>
            </div>
          )}
          <div className="speak-when">
            <span className="cap">{tr("Aris parle de lui-même quand")}</span>
            {SPEAK_WHEN.map((c) => (
              <label key={c.id}>
                <input type="checkbox" checked={speakWhen.includes(c.id)} onChange={() => toggleSpeak(c.id)} />
                {c.label}
              </label>
            ))}
            <span className="dim">
              {speakWhen.length ? "" : tr("Rien de coché : il ne parle que si tu lui parles.")}
            </span>
          </div>
          {!voice && <p className="v-err">{tr("Choisis d'abord une voix plus bas, dans « Voix de réponse ».")}</p>}
          {turns.map((t) => (
            <div key={t.id} className="turn">
              <p>
                <span className="cap">{tr("Toi")}</span> {t.you}
              </p>
              <p className="turn-a">
                <span className="cap">Aris</span> {t.error ? <span className="v-err">{t.error}</span> : (t.aris ?? "…")}
              </p>
              {!!t.sources?.length && (
                <p className="foot">
                  {tr("Trouvé en local dans : {list}", {
                    list: [...new Set(t.sources.map((x) => `${x.name} (${x.studio})`))].join(" · "),
                  })}
                </p>
              )}
              {t.llmMs !== null && (
                <p className="foot">
                  {tr("transcription {stt} s · réflexion {llm} s", {
                    stt: ((t.sttMs ?? 0) / 1000).toFixed(1),
                    llm: (t.llmMs / 1000).toFixed(1),
                  })}
                  {t.ttsMs !== null && tr(" · voix {tts} s", { tts: (t.ttsMs / 1000).toFixed(1) })}
                </p>
              )}
            </div>
          ))}
          {!turns.length && (
            <p className="empty">
              {tr(
                "Essaie : « Qui est occupé en ce moment ? » ou « Où en sont les tâches ? ». Aris répond à partir de l'état réel affiché dans la ville. Pour parler à un agent précis, choisis-le dans la liste au-dessus.",
              )}
            </p>
          )}
        </div>
      </section>

      <TaskPanel tasks={tasks} agents={agents} />

      {mem && (
        <section className="panel">
          <header className="panel-h">
            <h2 className="cap">{tr("Règles et mémoire d'Aris")}</h2>
            <button className={`tool ${mem.dirty ? "on" : ""}`} onClick={() => void saveMem()} disabled={!mem.dirty}>
              {tr("Enregistrer")}
            </button>
          </header>
          <div className="v-body mem">
            <label>
              <span className="cap">{tr("Règles (Aris les suit à chaque réponse)")}</span>
              <textarea
                rows={6}
                value={mem.rules}
                onChange={(e) => setMem({ ...mem, rules: e.target.value, dirty: true })}
              />
            </label>
            <label>
              <span className="cap">{tr("Mémoire (ce qu'il doit retenir)")}</span>
              <textarea
                rows={6}
                value={mem.memory}
                onChange={(e) => setMem({ ...mem, memory: e.target.value, dirty: true })}
              />
            </label>
          </div>
          <p className="foot mem-foot">
            {tr("À la voix : « Aris, nouvelle règle : … » ou « Aris, retiens que … ». Fichiers dans {dir}.", {
              dir: mem.dir,
            })}{" "}
            {mem.docsIndex
              ? tr("Aris connaît aussi l'index des documents et de leurs agents référents.")
              : tr("L'index des documents par agent référent n'est pas encore établi.")}
          </p>
        </section>
      )}

      <section className="panel">
        <header className="panel-h">
          <h2 className="cap">{tr("Moteurs")}</h2>
          <button className="tool" onClick={() => void refresh()}>
            {tr("Actualiser")}
          </button>
        </header>
        {statusErr && <p className="v-err">{statusErr}</p>}
        {status && (
          <div className="v-rows">
            <Row label={tr("Reconnaissance")} ok={status.whisper.present}>
              {tr("Whisper large-v3-turbo, local")} ·{" "}
              {status.whisper.present
                ? status.whisper.running
                  ? tr("chargé")
                  : tr("se charge au premier essai (20 à 30 s)")
                : tr("introuvable")}
            </Row>
            <Row label={tr("Voix de secours")} ok={status.piper.present && status.piper.voices.length > 0}>
              {status.piper.voices.length > 1
                ? tr("Piper, local · {n} voix françaises", { n: status.piper.voices.length })
                : tr("Piper, local · {n} voix française", { n: status.piper.voices.length })}
            </Row>
            <Row label={tr("Voix principale")} ok={status.elevenlabs.key ? !elevenErr : null}>
              ElevenLabs ·{" "}
              {status.elevenlabs.key
                ? (elevenErr ?? tr("clé trouvée, {n} voix de ton compte", { n: eleven.length }))
                : tr("clé absente : colle ta clé dans tools/voice.env")}
            </Row>
            <Row label={tr("Modèle de langage")} ok={!!status.ollama?.length}>
              {tr("Ollama, local")} · {status.ollama ? status.ollama.join(", ") || tr("aucun modèle") : tr("arrêté")}
            </Row>
          </div>
        )}
      </section>

      <section className="panel">
        <header className="panel-h">
          <h2 className="cap">{tr("Micro")}</h2>
          <span className="dim" ref={peakEl}>
            {tr("crête -")}
          </span>
        </header>
        <div className="v-body">
          <div className="v-line">
            <select
              value={deviceId}
              onChange={(e) => void startMic(e.target.value)}
              disabled={!devices.length}
              aria-label={tr("Micro")}
            >
              {!devices.length && <option value="">{tr("Active le micro pour voir la liste")}</option>}
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || tr("Micro sans nom")}
                </option>
              ))}
            </select>
            <button className={`tool ${micOn ? "on" : ""}`} onClick={() => (micOn ? stopMic() : void startMic())}>
              {micOn ? tr("Couper le micro") : tr("Activer le micro")}
            </button>
          </div>
          <div className="meter" aria-label={tr("Niveau du micro")}>
            <div ref={bar} />
          </div>
          <p className="foot">
            {tr(
              "Parle normalement : la barre doit rester verte, entre le tiers et les deux tiers. Rouge = saturation, baisse le gain.",
            )}
          </p>
          {micErr && <p className="v-err">{micErr}</p>}
        </div>
      </section>

      <section className="panel">
        <header className="panel-h">
          <h2 className="cap">{tr("Est-ce qu'on m'entend bien ?")}</h2>
          <button className="tool on" onClick={record} disabled={!micOn || recLeft > 0}>
            {recLeft > 0 ? tr("Enregistrement… {n} s", { n: recLeft }) : tr("Enregistrer {n} s", { n: REC_SECONDS })}
          </button>
        </header>
        <div className="v-body">
          {!takes.length && (
            <p className="empty">
              {tr(
                "Active le micro, clique « Enregistrer », dis une phrase. Tu pourras te réécouter et lire ce que Whisper a compris. Trois essais sont gardés.",
              )}
            </p>
          )}
          {takes.map((t) => (
            <div key={t.id} className="take">
              <audio controls src={t.url} />
              <div>
                <p className="take-t">
                  {t.error ? <span className="v-err">{t.error}</span> : (t.text ?? tr("Transcription en cours…"))}
                </p>
                <p className="foot">
                  {tr("Crête {db}", { db: fmtDb(t.peakDb) })}
                  {t.peakDb > -1 && tr(" · saturé")}
                  {t.peakDb < -35 && tr(" · très faible")}
                  {t.ms !== null &&
                    (t.cold
                      ? tr(" · transcrit en {s} s (chargement du modèle compris)", { s: (t.ms / 1000).toFixed(1) })
                      : tr(" · transcrit en {s} s", { s: (t.ms / 1000).toFixed(1) }))}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <header className="panel-h">
          <h2 className="cap">{tr("Voix de réponse")}</h2>
          <span className="dim">
            {speak.ms !== null ? tr("générée en {s} s", { s: (speak.ms / 1000).toFixed(1) }) : ""}
          </span>
        </header>
        <div className="v-body">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={1500}
            aria-label={tr("Phrase à dire")}
          />
          <div className="v-line">
            <select value={voice} onChange={(e) => setVoice(e.target.value)} aria-label={tr("Voix")}>
              {eleven.length > 0 && (
                <optgroup label={tr("ElevenLabs (en ligne)")}>
                  {eleven.map((v) => (
                    <option key={v.id} value={`elevenlabs:${v.id}`}>
                      {v.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={tr("Piper (local)")}>
                {status?.piper.voices.map((v) => (
                  <option key={v} value={`piper:${v}`}>
                    {v.replace("fr_FR-", "").replace("-medium", "")}
                  </option>
                ))}
              </optgroup>
            </select>
            <button className="tool on" onClick={() => void listen()} disabled={!voice || !text.trim() || speak.busy}>
              {speak.busy ? tr("Génération…") : tr("Écouter")}
            </button>
          </div>
          {speak.url && <audio controls src={speak.url} />}
          {speak.error && <p className="v-err">{speak.error}</p>}
          <p className="foot">
            {tr("Avec ElevenLabs, le texte de la phrase part chez ElevenLabs. Avec Piper, tout reste sur ce PC.")}
          </p>
        </div>
      </section>
    </main>
  );
}
