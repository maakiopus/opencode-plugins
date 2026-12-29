/**
 * team-awareness — OpenCode V2 server plugin.
 *
 * Injects a bounded, durable roster of active teammate sessions into each
 * session's instructions on its first prompt, so agents know their team exists
 * before spawning duplicate work. Uses only V2 plugin APIs:
 * `ctx.session.hook("prompt", ...)` and `ctx.session.instructions.entry.put`.
 */
const ACTIVE_WINDOW_MS = 2 * 60 * 60 * 1000;
const MAX_ROWS = 10;
const JUNK_TITLE = /^(?:greeting|hi|hello|test)$|\(fork #\d+\)|^#btw\s/i;
const ROSTER_KEY = "team-roster";

const CONTRACT =
  "Coordination: check `team_query` / `/list-agents` for full state before spawning duplicate work. " +
  "Message teammates with `team_send` (OpenCode sessions) or `peer_send` (Hermes/cross-terminal peers). " +
  "Respect file ownership; do not edit another session's files without coordinating.";

function unwrap(value) {
  return value && typeof value === "object" && "data" in value ? value.data : value;
}

function isRunning(session) {
  const busy = session.time?.busy;
  const idle = session.time?.idle;
  return busy != null && (idle == null || busy > idle);
}

function relationOf(self, session) {
  if (session.parentID === self.id) return "child";
  if (self.parentID && session.parentID === self.parentID) return "sibling";
  if (!self.parentID && !session.parentID) return "other root";
  return session.parentID ? "child session" : "root";
}

function buildRoster(self, sessions, now) {
  const rows = (sessions ?? [])
    .filter((s) => {
      if (!s || s.id === self.id || s.projectID !== self.projectID) return false;
      if (s.time?.archived != null) return false;
      if (JUNK_TITLE.test((s.title ?? "").trim())) return false;
      return isRunning(s) || now - (s.time?.updated ?? 0) <= ACTIVE_WINDOW_MS;
    })
    .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
    .slice(0, MAX_ROWS);

  if (rows.length === 0) return "";
  const lines = rows.map(
    (s) =>
      `- ${s.title || s.id} | ${s.agent ?? "build"} | ${isRunning(s) ? "running" : "idle"} | ${relationOf(self, s)} | ${s.id}`,
  );
  return `Team roster (active sessions in this project):\n${lines.join("\n")}\n${CONTRACT}`;
}

export default {
  id: "team-awareness",
  async setup(ctx) {
    const initialized = new Set();

    await ctx.session.hook("prompt", async (event) => {
      const sessionID = event?.sessionID;
      if (!sessionID || initialized.has(sessionID)) return;
      try {
        const self = unwrap(await ctx.session.get({ sessionID }));
        if (!self?.projectID) return;
        const sessions = unwrap(await ctx.session.list());
        const value = buildRoster(self, Array.isArray(sessions) ? sessions : [], Date.now());
        if (value) {
          await ctx.session.instructions.entry.put({
            sessionID,
            key: ROSTER_KEY,
            value,
          });
        }
        initialized.add(sessionID);
      } catch {
        // Never fail the user's prompt; retry on the next one.
      }
    });
  },
};
