/**
 * Team-family rows for the sidebar, sourced from the TUI's reactive session
 * store (the same store `jabr/opencode-team-plugin` uses for /list-agents).
 * Children belong to the Subagents section; Team covers parent, siblings,
 * and other roots in the same project.
 */
export interface TeamSession {
  id: string;
  parentID?: string;
  title?: string;
  agent?: string;
  projectID?: string;
  time?: { created?: number; updated?: number; archived?: number | null };
}

export interface TeamStore {
  list(): TeamSession[] | undefined;
  get(id: string): TeamSession | undefined;
  status(id: string): string;
  permission?: { list(id: string): unknown[] | undefined };
  form?: { list(id: string): unknown[] | undefined };
  pending?: { list(id: string): unknown[] | undefined };
}

export interface TeamContext {
  data: { session: TeamStore };
}

export type TeamFilter = "active" | "all";

export type TeamStatus = "running" | "blocked" | "failed" | "done" | "idle";

const ACTIVE_WINDOW_MS = 2 * 60 * 60 * 1000;
const JUNK_TITLE = /^(?:greeting|hi|hello|test)$|\(fork #\d+\)|^#btw\s/i;

export interface TeamRow {
  id: string;
  category: "parent" | "sibling" | "other root";
  title: string;
  status: TeamStatus;
  inbox: number;
}

const CATEGORY_TAG: Record<TeamRow["category"], string> = {
  parent: "P",
  sibling: "S",
  "other root": "~",
};

export function categoryTag(category: TeamRow["category"]): string {
  return CATEGORY_TAG[category];
}

export function statusSymbol(status: TeamStatus): string {
  switch (status) {
    case "running":
      return "●";
    case "blocked":
      return "!";
    case "failed":
      return "✕";
    case "done":
      return "✓";
    default:
      return "○";
  }
}

function deriveTeamStatus(context: TeamContext, id: string): TeamStatus {
  const store = context.data.session;
  if ((store.permission?.list(id)?.length ?? 0) > 0) return "blocked";
  if ((store.form?.list(id)?.length ?? 0) > 0) return "blocked";
  const raw = String(store.status(id) ?? "").toLowerCase();
  if (raw.includes("fail") || raw.includes("error")) return "failed";
  if (raw.includes("run") || raw.includes("busy")) return "running";
  if (raw.includes("done") || raw.includes("complete")) return "done";
  return "idle";
}

function isActive(session: TeamSession, status: TeamStatus, inbox: number, now: number): boolean {
  if (session.time?.archived != null) return false;
  if (JUNK_TITLE.test(session.title?.trim() ?? "")) return false;
  if (status === "running" || inbox > 0) return true;
  return now - (session.time?.updated ?? 0) <= ACTIVE_WINDOW_MS;
}

export function teamRows(
  context: TeamContext,
  focusID: string | undefined,
  filter: TeamFilter = "active",
): TeamRow[] {
  if (!focusID) return [];
  const store = context.data.session;
  const self = store.get(focusID);
  if (!self) return [];
  const now = Date.now();
  const all = (store.list() ?? []).filter((session) => {
    if (session.projectID !== self.projectID || session.id === focusID) return false;
    if (filter === "all") return true;
    return isActive(
      session,
      deriveTeamStatus(context, session.id),
      store.pending?.list(session.id)?.length ?? 0,
      now,
    );
  });
  const byCreated = (a: TeamSession, b: TeamSession) =>
    (a.time?.created ?? 0) - (b.time?.created ?? 0);

  const rows: Array<{ session: TeamSession; category: TeamRow["category"] }> = [];
  if (self.parentID) {
    const parent = store.get(self.parentID);
    if (parent) rows.push({ session: parent, category: "parent" });
    rows.push(
      ...all
        .filter((s) => s.parentID === self.parentID && s.id !== self.parentID)
        .sort(byCreated)
        .map((session) => ({ session, category: "sibling" as const })),
    );
  } else {
    rows.push(
      ...all
        .filter((s) => !s.parentID && s.time?.archived == null)
        .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
        .map((session) => ({ session, category: "other root" as const })),
    );
  }
  return rows.map(({ session, category }) => ({
    id: session.id,
    category,
    title: session.title?.trim() || session.id,
    status: deriveTeamStatus(context, session.id),
    inbox: store.pending?.list(session.id)?.length ?? 0,
  }));
}
