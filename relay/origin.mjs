// Cross-site request guard. The relay listens on localhost without authentication, so a web page open in
// a browser could otherwise call it (and, for instance, have a message sent to an agent).
// Pure: no state, no I/O.

/** Origins the window itself may have: the dev server, and Tauri's own schemes. */
export function allowedOrigins(port) {
  return new Set([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
  ]);
}

/**
 * True when the request comes from another web origin. Requests without an Origin header (curl, the
 * Claude Code hooks, same-origin GETs) are local tools and are let through.
 */
export function isForeignOrigin(headers, port) {
  // DNS rebinding: a page on another name that resolves to this PC would be "same origin" for its own
  // name. Only the local names of the dev server are accepted.
  const host = String(headers?.host ?? "").toLowerCase();
  if (host && !new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]).has(host)) return true;
  const origin = headers?.origin;
  if (origin && origin !== "null") return !allowedOrigins(port).has(String(origin).replace(/\/$/, ""));
  if (origin === "null") return true; // sandboxed or file:// page
  return headers?.["sec-fetch-site"] === "cross-site";
}
