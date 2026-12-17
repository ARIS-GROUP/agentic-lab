// List of voices with a male / female filter: click a voice to use it, the play button to hear it.
import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faPlay } from "@fortawesome/free-solid-svg-icons";
import { playSample, splitName, type Gender, type Voice } from "./useVoices";

const FILTERS: { id: Gender; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "male", label: "Homme" },
  { id: "female", label: "Femme" },
];
const GENDER_LABEL: Record<string, string> = { male: "Homme", female: "Femme", neutral: "Neutre" };

export function VoiceList({
  voices,
  current,
  onChoose,
}: {
  voices: Voice[];
  current: string;
  onChoose: (v: Voice) => void;
}) {
  const [filter, setFilter] = useState<Gender>("all");
  const shown = voices.filter((v) => filter === "all" || v.gender === filter);
  return (
    <div className="voice-list">
      <div className="voice-filter" role="tablist" aria-label="Genre de la voix">
        {FILTERS.map((f) => (
          <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <ul>
        {shown.map((v) => {
          const { short, style } = splitName(v.name);
          const on = current === `elevenlabs:${v.id}`;
          return (
            <li key={v.id} data-on={on || undefined}>
              <button className="voice-pick" onClick={() => onChoose(v)} aria-pressed={on}>
                <span className="voice-name">
                  {short}
                  <small>{[v.gender && GENDER_LABEL[v.gender], v.accent, style].filter(Boolean).join(" · ")}</small>
                </span>
                {on && <FontAwesomeIcon icon={faCheck} className="voice-check" />}
              </button>
              <button
                className="voice-play"
                onClick={() => playSample(v)}
                aria-label={`Écouter ${short}`}
                title="Écouter"
              >
                <FontAwesomeIcon icon={faPlay} />
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="voice-empty">Aucune voix dans cette catégorie.</li>}
      </ul>
    </div>
  );
}
