import type { RefObject } from "react";
import { STATUS_COLOR } from "../core/agents";

/** City view: the isometric campus canvas, its legend and the in-game chat. */
export function CampusView({
  host,
  setOrbHost,
  setChatHost,
}: {
  host: RefObject<HTMLDivElement | null>;
  setOrbHost: (el: HTMLElement | null) => void;
  setChatHost: (el: HTMLElement | null) => void;
}) {
  return (
    <main className="stage">
      <div className="canvas" ref={host} />
      <div ref={setOrbHost} />
      <div className="hud">
        <span>
          <i style={{ background: STATUS_COLOR.busy }} />
          Occupé
        </span>
        <span>
          <i style={{ background: STATUS_COLOR.waiting }} />
          En attente de toi
        </span>
        <span>
          <i style={{ background: STATUS_COLOR.idle }} />
          Disponible
        </span>
        <span className="dim">Glisser pour déplacer · molette pour zoomer</span>
      </div>
      {/* The Aris chat lives inside the scene, at the top right. */}
      <div ref={setChatHost} className="float-chat in-game" />
    </main>
  );
}
