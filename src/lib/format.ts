export const clock = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour12: false });
export const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;
