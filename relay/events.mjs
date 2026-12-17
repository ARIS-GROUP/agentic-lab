// Live updates pushed to the window over the dev server's WebSocket.
// The channels do nothing until the Vite plugin connects them (see index.mjs).

export const push = {
  /** The whole task list, after every change. */
  tasks: () => {},
  /** One feed event: { type: "add" | "update", item }. */
  feed: () => {},
  /** Context fill of every session: sessionId → 0..1. */
  context: () => {},
  /** Every chosen pseudo: session name → pseudo. */
  pseudos: () => {},
  /** A spoken step of Aris while he answers: { text }. */
  step: () => {},
};

/** Connects the channels to a Vite dev server. */
export function connect(server) {
  const to = (event) => (data) => server.ws.send({ type: "custom", event, data });
  push.tasks = to("agenticlab:tasks");
  push.feed = to("agenticlab:feed");
  push.context = to("agenticlab:context");
  push.pseudos = to("agenticlab:pseudos");
  push.step = to("agenticlab:aris-step");
}
