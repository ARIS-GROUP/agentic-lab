// Local configuration served by the relay (agenticlab.config.json): director name, brand and studios.
import { applyStudios, type StudioConfig } from "./studios";

export interface AppConfig {
  /** Name shown on the director's office and at the root of the agent network. */
  director: string;
  brand: { name: string; by: string };
  /** Studio given to an agent in the configuration file, by session name (lower case): "rd_1" → "sentinel". */
  placements: Record<string, string>;
}

export const appConfig: AppConfig = { director: "Director", brand: { name: "AGENTIC LAB", by: "" }, placements: {} };

/** Loads the configuration once, before the first render. Any failure keeps the built-in defaults. */
export async function loadAppConfig(): Promise<void> {
  try {
    const r = await fetch("/__agenticlab/voice/config", { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return;
    const d = (await r.json()) as {
      director?: string;
      brand?: { name?: string; by?: string };
      studios?: StudioConfig[];
      placements?: Record<string, string>;
    };
    if (d.director) appConfig.director = d.director;
    if (d.brand?.name) appConfig.brand.name = d.brand.name;
    if (typeof d.brand?.by === "string") appConfig.brand.by = d.brand.by;
    if (Array.isArray(d.studios)) applyStudios(d.studios);
    if (d.placements && typeof d.placements === "object")
      for (const [k, v] of Object.entries(d.placements))
        if (typeof v === "string") appConfig.placements[k.toLowerCase()] = v;
  } catch {
    /* relay not reachable: defaults stay in place */
  }
}
