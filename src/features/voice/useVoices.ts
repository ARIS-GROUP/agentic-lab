// Aris's voice: the ElevenLabs voices of the account, and the one in use. A change applies to the next sentence.
import { t } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

const API = "/__agenticlab/voice";

export interface Voice {
  id: string;
  name: string;
  gender: "male" | "female" | "neutral" | null;
  accent: string | null;
  age: string | null;
}
export type Gender = "all" | "male" | "female";

/** "Roger - Laid-Back, Casual, Resonant" → { short: "Roger", style: "Laid-Back, Casual, Resonant" }. */
export const splitName = (name: string) => {
  const [short, ...rest] = name.split(/\s+-\s+/);
  return { short: short.trim(), style: rest.join(" - ").trim() };
};

export function useVoices() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [current, setCurrent] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetch(`${API}/eleven-voices`)
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setVoices(d) : setError(d.error ?? t("Voix indisponibles"))))
      .catch(() => setError(t("Voix indisponibles")));
    void fetch(`${API}/voice-pref`)
      .then((r) => r.json())
      .then((d) => setCurrent(String(d.voice ?? "")))
      .catch(() => {});
  }, []);
  const choose = useCallback((v: Voice) => {
    const voice = `elevenlabs:${v.id}`;
    setCurrent(voice);
    void fetch(`${API}/voice-pref`, {
      method: "POST",
      body: JSON.stringify({ voice, name: splitName(v.name).short }),
    }).catch(() => {});
  }, []);
  const currentVoice = voices.find((v) => `elevenlabs:${v.id}` === current) ?? null;
  return { voices, current, currentVoice, choose, error };
}

let preview: HTMLAudioElement | null = null;
/** Plays a short sample of a voice, through the relay (the same path as Aris's speech). */
export function playSample(v: Voice) {
  preview?.pause();
  const text = `Salut, je suis Aris, avec la voix de ${splitName(v.name).short}.`;
  preview = new Audio(
    `${API}/speak?voice=${encodeURIComponent(`elevenlabs:${v.id}`)}&text=${encodeURIComponent(text)}&n=${Date.now()}`,
  );
  void preview.play().catch(() => {});
}
