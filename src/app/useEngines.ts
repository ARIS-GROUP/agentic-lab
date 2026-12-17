import { useEffect, useState } from "react";

export type Engines = { llm: boolean; stt: boolean; tts: boolean; web: boolean };

/** State of the voice engines, for the status bar */
export function useEngines() {
  const [engines, setEngines] = useState<Engines | null>(null);
  useEffect(() => {
    const load = () =>
      fetch("/__agenticlab/voice/status")
        .then((r) => r.json())
        .then((d) =>
          setEngines({
            llm: Array.isArray(d.ollama) && d.ollama.length > 0,
            stt: !!d.whisper?.running,
            tts: !!d.elevenlabs?.key || !!d.piper?.present,
            web: !!d.search?.key,
          }),
        )
        .catch(() => setEngines({ llm: false, stt: false, tts: false, web: false }));
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, []);
  return engines;
}
