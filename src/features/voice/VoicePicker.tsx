// Bottom-right widget of the home view: Aris's current voice, and a list to change it at once.
import { t } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronUp, faWaveSquare } from "@fortawesome/free-solid-svg-icons";
import { VoiceList } from "./VoiceList";
import { splitName, useVoices } from "./useVoices";

export function VoicePicker() {
  const { voices, current, currentVoice, choose, error } = useVoices();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const label = currentVoice ? splitName(currentVoice.name).short : t("Voix d'Aris");
  return (
    <div className="voice-picker" ref={box}>
      {open && (
        <div className="voice-pop" role="dialog" aria-label={t("Voix d'Aris")}>
          <div className="voice-pop-h">{t("Voix d'Aris")}</div>
          {error ? (
            <p className="voice-empty">{error}</p>
          ) : (
            <VoiceList voices={voices} current={current} onChoose={choose} />
          )}
        </div>
      )}
      <button
        className="voice-chip"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={t("Changer la voix d'Aris")}
      >
        <FontAwesomeIcon icon={faWaveSquare} />
        <span>{label}</span>
        <FontAwesomeIcon icon={faChevronUp} className="voice-chev" data-open={open || undefined} />
      </button>
    </div>
  );
}
