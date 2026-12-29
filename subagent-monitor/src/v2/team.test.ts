import { describe, expect, it } from "vitest";
import { teamRows, type TeamContext, type TeamSession } from "./team.js";

function context(sessions: TeamSession[], status: (id: string) => string = () => "idle"): TeamContext {
  return {
    data: {
      session: {
        list: () => sessions,
        get: (id) => sessions.find((s) => s.id === id),
        status,
        permission: { list: () => [] },
        form: { list: () => [] },
        pending: { list: (id) => (id === "sib-1" ? [1, 2] : []) },
      },
    },
  };
}

describe("teamRows", () => {
  const sessions: TeamSession[] = [
    { id: "self", parentID: "parent", projectID: "proj", title: "Current" },
    { id: "parent", projectID: "proj", title: "Coordinator" },
    { id: "sib-1", parentID: "parent", projectID: "proj", title: "Backend" },
    { id: "other-proj", parentID: "parent", projectID: "other", title: "Foreign" },
  ];

  it("returns parent and siblings in the same project, with inbox count", () => {
    const rows = teamRows(context(sessions, (id) => (id === "sib-1" ? "running" : "idle")), "self");
    expect(rows).toEqual([
      { id: "parent", category: "parent", title: "Coordinator", status: "idle", inbox: 0 },
      { id: "sib-1", category: "sibling", title: "Backend", status: "running", inbox: 2 },
    ]);
  });

  it("marks permission asks as blocked", () => {
    const ctx = context(sessions);
    ctx.data.session.permission = { list: (id) => (id === "parent" ? [{}] : []) };
    expect(teamRows(ctx, "self")[0]?.status).toBe("blocked");
  });

  it("lists other roots for a root session", () => {
    const rows = teamRows(context(sessions), "parent");
    expect(rows).toEqual([]);
    const withRoot = context([
      ...sessions,
      { id: "root-2", projectID: "proj", title: "Other", time: { updated: Date.now() } },
    ]);
    expect(teamRows(withRoot, "parent")).toEqual([
      { id: "root-2", category: "other root", title: "Other", status: "idle", inbox: 0 },
    ]);
  });

  it("returns no rows without a focused session", () => {
    expect(teamRows(context(sessions), undefined)).toEqual([]);
  });

  it("hides junk and stale roots in active filter but shows them in all", () => {
    const now = Date.now();
    const withJunk = context([
      ...sessions,
      { id: "greet", projectID: "proj", title: "Greeting", time: { updated: now } },
      { id: "stale", projectID: "proj", title: "Old task", time: { updated: now - 10 * 60 * 60 * 1000 } },
      { id: "fresh", projectID: "proj", title: "Active task", time: { updated: now } },
    ]);
    const active = teamRows(withJunk, "parent");
    expect(active.map((r) => r.id)).toEqual(["fresh"]);
    const all = teamRows(withJunk, "parent", "all");
    expect(all.map((r) => r.id)).toContain("greet");
    expect(all.map((r) => r.id)).toContain("stale");
  });
});
