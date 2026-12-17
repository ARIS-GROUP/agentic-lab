import { t } from "../../i18n";
import { useEffect, useMemo, useState } from "react";
import { ImageViewer } from "../../components/ImageViewer";
import {
  currentImages,
  foundImageUrl,
  onImageCommand,
  onImages,
  setScreen,
  showImages,
  type ImageSet,
} from "../../lib/ui-events";
import { FloatPanel } from "./FloatPanel";

/**
 * The images Aris found ("montre-moi des photos de Lyon"), each one numbered so that the director can
 * drive them by voice: "agrandis la 2", "ferme la 3", "ferme les images". A click opens the zoom viewer.
 */
export function ImagesPanel() {
  const [set, setSet] = useState<ImageSet | null>(currentImages);
  /** Images a site refused to give, and images the director closed. */
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<number | null>(null);

  useEffect(
    () =>
      onImages((s) => {
        setSet(s);
        setFailed(new Set());
        setClosed(new Set());
        setZoom(null);
      }),
    [],
  );

  // The first `count` images that load are shown; the spares take the place of those that fail.
  const shown = useMemo(
    () => (set ? set.items.filter((it) => !failed.has(it.id)).slice(0, set.count) : []),
    [set, failed],
  );
  const visible = shown.filter((it) => !closed.has(it.id));

  useEffect(() => {
    setScreen({ images: visible.length });
    return () => setScreen({ images: 0 });
  }, [visible.length]);

  useEffect(
    () =>
      onImageCommand((c) => {
        const ids = visible.map((it) => it.id);
        const pick = (ns: number[]) => ns.map((n) => ids[n - 1]).filter(Boolean);
        if (c.action === "zoom" && c.which !== "all") {
          const id = pick(c.which)[0];
          if (id) setZoom(ids.indexOf(id));
          return;
        }
        if (c.which === "all") {
          const keep = new Set(pick(c.except ?? []));
          if (!keep.size) return showImages(null);
          setClosed((s) => new Set([...s, ...ids.filter((id) => !keep.has(id))]));
        } else {
          const gone = pick(c.which);
          setClosed((s) => new Set([...s, ...gone]));
        }
        setZoom(null);
      }),
    [visible],
  );

  const open = !!set && visible.length > 0;
  const caption = (id: string) => set?.items.find((it) => it.id === id)?.caption || "";
  return (
    <>
      <FloatPanel
        id="images"
        title={set ? t("Images · {query}", { query: set.query }) : t("Images")}
        open={open}
        onClose={() => showImages(null)}
        className="float-images"
        resizable
      >
        <div className="found-grid">
          {visible.map((it, i) => (
            <figure key={it.id} className="found-tile">
              <button
                onClick={() => setZoom(i)}
                aria-label={t("Agrandir l'image {n}", { n: i + 1 })}
                title={it.caption}
              >
                <img
                  src={foundImageUrl(it.id)}
                  alt={it.caption || t("Image {n}", { n: i + 1 })}
                  onError={() => setFailed((s) => new Set(s).add(it.id))}
                />
                <span className="found-n mono">{i + 1}</span>
              </button>
              {it.caption && <figcaption>{it.caption}</figcaption>}
            </figure>
          ))}
        </div>
      </FloatPanel>
      {open && zoom !== null && visible[zoom] && (
        <ImageViewer
          key={zoom}
          paths={visible.map((it) => it.id)}
          start={zoom}
          onClose={() => setZoom(null)}
          src={foundImageUrl}
          name={(id) => t("Image {n}", { n: visible.findIndex((it) => it.id === id) + 1 })}
          detail={caption}
        />
      )}
    </>
  );
}
