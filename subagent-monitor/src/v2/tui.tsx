// Subagent monitor — OpenCode V2-native entrypoint.
//
// Renders the subagent list appended to `sidebar.content` and a compact
// busy/failed/done summary in the home footer status row, ported from the V1
// `./tui` feature set for OpenCode 2.x. The V1 entrypoint stays untouched.
//
// The keymap layer is owned by a mounted component (not by `setup`) because
// `context.keymap.layer` resolves a Solid context owned by the caller.

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import type { KeymapCommand } from "@opencode/plugin/tui/context";
import type { ColorInput, MouseEvent } from "@opentui/core";
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from "solid-js";
import type { Store } from "solid-js/store";
import {
  CURSOR_MARKER,
  FOCUS_INDICATOR,
  LABEL_INDENT,
  LABEL_WIDTH,
  SIDEBAR_ARROW_COLLAPSED,
  SIDEBAR_ARROW_EXPANDED,
  labelFor,
  metaFor,
  modelLineFor,
  statusMarker,
  wrapLabel,
  type V2ModelEntry,
} from "./format.js";
import {
  byPriority,
  deriveStatus,
  isBusy,
  maxCandidates,
  type V2LiveStatus,
  type V2Session,
} from "./reconcile.js";
import { PLUGIN_ID } from "./plugin-id.js";
import {
  moveSelection,
  selectionIndex,
  selectionTarget,
} from "./selection.js";
import { THEME_TOKENS, resolveColor } from "./theme.js";
import { categoryTag, statusSymbol, teamRows, type TeamContext, type TeamFilter, type TeamStatus } from "./team.js";

// The V2 `sidebar.content` slot publishes no width, so the row budget is a
// constant sized to the sidebar's inner area (about 36 columns at the host
// default). Rows wrap themselves instead of letting the renderer break a line
// at an arbitrary column.
const REFRESH_COALESCE_MS = 200;
const ELAPSED_TICK_MS = 1000;
const MAX_DONE_ROWS = 3;

type MonitorContext = ReturnType<typeof usePlugin>;

interface Prefs {
  expanded: boolean;
  showCompleted: boolean;
  teamExpanded: boolean;
  teamFilter: TeamFilter;
}

interface MonitorState {
  context: MonitorContext | null;
  prefs: Store<Prefs> | null;
  setPrefs:
    | ((mutation: (draft: Prefs) => void) => Promise<void>)
    | null;
}

// Plugin-scoped state (one instance per TUI).
const state: MonitorState = { context: null, prefs: null, setPrefs: null };

const [tick, setTick] = createSignal(0);
const [focused, setFocused] = createSignal(false);
// The cursor follows a session ID; `lastIndex` is only the fallback position
// when the selected session leaves the visible rows.
const [selectedID, setSelectedID] = createSignal<string | undefined>(undefined);
const [lastIndex, setLastIndex] = createSignal(0);
const [activeSessionID, setActiveSessionID] = createSignal<
  string | undefined
>(undefined);
// Pointer state is keyed by session ID too: rows are recreated on refresh, so
// per-row signals would drop the hover highlight mid-hover.
const [hoveredID, setHoveredID] = createSignal<string | undefined>(undefined);
// The row a press started on; only a release on the same row opens it, so the
// release never lands on the next screen (the V1 ghost-click fix, #73).
let pressedID: string | undefined;

let lastRefreshAt = 0;

// Coalesce the flood of server events into at most one recompute per frame
// budget.
function requestRefresh(): void {
  const now = Date.now();
  if (now - lastRefreshAt < REFRESH_COALESCE_MS) return;
  lastRefreshAt = now;
  setTick((value) => value + 1);
}

function toV2Session(
  session:
    | (V2Session & {
        parentID?: string;
        title?: string;
        agent?: string;
      })
    | undefined,
  live?: V2LiveStatus,
): V2Session | undefined {
  if (!session) return undefined;
  return {
    id: session.id,
    parentID: session.parentID,
    title: session.title,
    agent: session.agent,
    model: session.model,
    location: session.location,
    outcome: session.outcome,
    live,
    tokens: session.tokens,
    time: session.time,
  };
}

// The host's live run state is the source of truth for outcome-less children
// (legacy rows, killed runs); undefined when the host does not expose it.
function liveStatus(
  context: MonitorContext,
  sessionID: string,
): V2LiveStatus | undefined {
  try {
    const status = context.data.session.status?.(sessionID);
    return status === "running" || status === "idle" ? status : undefined;
  } catch {
    return undefined;
  }
}

function childrenOf(sessionID: string | undefined): V2Session[] {
  const context = state.context;
  tick(); // recompute when the refresh signal changes
  if (!context || !sessionID) return [];
  try {
    return (context.data.session.family(sessionID) ?? [])
      .map((id) =>
        toV2Session(context.data.session.get(id), liveStatus(context, id)),
      )
      .filter(
        (session): session is V2Session =>
          Boolean(session && session.parentID),
      )
      .sort((a, b) => byPriority(a, b));
  } catch {
    return [];
  }
}

function allSubagents(): V2Session[] {
  const context = state.context;
  tick();
  if (!context) return [];
  try {
    return (context.data.session.list() ?? [])
      .map((session) =>
        toV2Session(session, liveStatus(context, session.id)),
      )
      .filter(
        (session): session is V2Session =>
          Boolean(session && session.parentID),
      );
  } catch {
    return [];
  }
}

// Display names come from the host's cached model catalog for the session's
// location; an unsynced catalog falls back to the raw model ID.
function modelLine(session: V2Session): string | undefined {
  if (!session.model) return undefined;
  let models: readonly V2ModelEntry[] | undefined;
  try {
    models = state.context?.data.location.model.list(session.location);
  } catch {
    models = undefined;
  }
  return modelLineFor(session, models);
}

// --- theme colors ---
// Read on every render (never cached at mount) so rows follow theme switches.
function themeColor(name: keyof typeof THEME_TOKENS): ColorInput {
  const token = THEME_TOKENS[name];
  return resolveColor(state.context?.theme, token.path, token.fallback);
}

function fgFor(session: V2Session): ColorInput {
  switch (deriveStatus(session)) {
    case "running":
      return themeColor("running");
    case "stale":
      return themeColor("stale");
    case "error":
      return themeColor("error");
    case "done":
      return themeColor("done");
    default:
      return themeColor("muted");
  }
}

// --- prefs ---

function mutatePrefs(mutation: (draft: Prefs) => void): void {
  if (!state.setPrefs) return;
  void state.setPrefs(mutation).catch(() => {});
}

// Shared by the header click and the palette, so both flip the same pref.
function toggleExpanded(): void {
  mutatePrefs((draft) => {
    draft.expanded = !draft.expanded;
  });
}

function toggleCompleted(): void {
  mutatePrefs((draft) => {
    draft.showCompleted = !draft.showCompleted;
  });
}

function toggleTeamExpanded(): void {
  mutatePrefs((draft) => {
    draft.teamExpanded = !draft.teamExpanded;
  });
}

function toggleTeamFilter(): void {
  mutatePrefs((draft) => {
    draft.teamFilter = draft.teamFilter === "active" ? "all" : "active";
  });
}

// --- keymap layers (must be owned by a component, not by setup) ---

// Reachable in every input mode, including while a dialog such as the command
// palette is open, so the palette can list and run them.
function globalCommands(): KeymapCommand[] {
  return [
    {
      id: `${PLUGIN_ID}.focus`,
      title: "Toggle subagent list focus",
      group: "Subagents",
      // Alt+B is prompt word navigation (including Option+Left on macOS).
      bind: "<leader>z",
      palette: true,
      run: () => {
        setFocused((value) => !value);
      },
    },
    // Palette-only entries: no key binding, so they never capture typing and
    // need no focus guard.
    {
      id: `${PLUGIN_ID}.palette.history`,
      title: "Subagents: Toggle completed history",
      group: "Subagents",
      bind: false,
      palette: true,
      run: toggleCompleted,
    },
    {
      id: `${PLUGIN_ID}.palette.monitor`,
      title: "Subagents: Toggle monitor",
      group: "Subagents",
      bind: false,
      palette: true,
      run: toggleExpanded,
    },
    {
      id: `${PLUGIN_ID}.palette.team-filter`,
      title: "Team: Toggle active/all filter",
      group: "Team",
      bind: false,
      palette: true,
      run: toggleTeamFilter,
    },
    {
      id: `${PLUGIN_ID}.palette.team-monitor`,
      title: "Team: Toggle management pane",
      group: "Team",
      bind: false,
      palette: true,
      run: toggleTeamExpanded,
    },
  ];
}

// Bare-key list commands. Their layer runs in the host's base input mode only,
// so a dialog (the palette pushes "modal") gets its own keys back.
function listCommands(
  context: MonitorContext,
  rows: () => V2Session[],
): KeymapCommand[] {
  const move = (delta: number) => {
    if (!focused()) return false;
    const next = moveSelection(rows(), selectedID(), lastIndex(), delta);
    if (!next) return;
    setSelectedID(next.id);
    setLastIndex(next.index);
  };

  const openCursor = () => {
    if (!focused()) return false;
    const target = selectionTarget(rows(), selectedID(), lastIndex());
    if (!target) return;
    context.ui.router.navigate({ type: "session", sessionID: target.id });
  };

  return [
    {
      id: `${PLUGIN_ID}.up`,
      bind: "k",
      run: () => move(-1),
    },
    {
      id: `${PLUGIN_ID}.down`,
      bind: "j",
      run: () => move(1),
    },
    {
      id: `${PLUGIN_ID}.open`,
      bind: "enter",
      run: openCursor,
    },
    {
      id: `${PLUGIN_ID}.history`,
      title: "Toggle completed subagent history",
      group: "Subagents",
      bind: "c",
      run: () => {
        if (!focused()) return false;
        toggleCompleted();
      },
    },
    {
      id: `${PLUGIN_ID}.collapse`,
      title: "Collapse subagent monitor",
      group: "Subagents",
      bind: "h",
      run: () => {
        if (!focused()) return false;
        mutatePrefs((draft) => {
          draft.expanded = false;
        });
      },
    },
    {
      id: `${PLUGIN_ID}.expand`,
      title: "Expand subagent monitor",
      group: "Subagents",
      bind: "l",
      run: () => {
        if (!focused()) return false;
        mutatePrefs((draft) => {
          draft.expanded = true;
        });
      },
    },
    {
      id: `${PLUGIN_ID}.unfocus`,
      bind: "escape",
      run: () => {
        if (!focused()) return false;
        setFocused(false);
      },
    },
  ];
}

// `context.keymap.layer` resolves a Solid context owned by the calling
// component, so it can only run inside a mounted component body — never inside
// setup().
function useKeymapLayer(
  context: MonitorContext,
  rows: () => V2Session[],
): void {
  try {
    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: globalCommands(),
    }));
    // No `mode`: the host defaults to its base mode, so the layer is inactive
    // while any dialog, menu or autocomplete owns the keyboard.
    context.keymap.layer(() => ({
      enabled: focused,
      priority: 100,
      commands: listCommands(context, rows),
    }));
  } catch {
    // Shortcuts stay unavailable when the host has no keymap provider mounted yet.
  }
}

// --- components ---

function SidebarSubagents(props: { sessionID: string }) {
  const context = usePlugin();

  const items = createMemo(() => childrenOf(props.sessionID));
  const visible = createMemo(() =>
    maxCandidates(items(), state.prefs?.showCompleted ?? false, MAX_DONE_ROWS),
  );

  useKeymapLayer(context, visible);

  createEffect(() => {
    const sessionID = props.sessionID;
    if (!sessionID) return;
    // A selection belongs to one parent session's list.
    if (untrack(activeSessionID) !== sessionID) {
      setSelectedID(undefined);
      setLastIndex(0);
    }
    setActiveSessionID(sessionID);
    context.data.session.sync(sessionID).catch(() => {});
    requestRefresh();
  });

  const [now, setNow] = createSignal(Date.now());
  createEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ELAPSED_TICK_MS);
    onCleanup(() => clearInterval(timer));
  });

  const cursorIndex = createMemo(() =>
    selectionIndex(visible(), selectedID(), lastIndex()),
  );

  // Pin the selection to the row the marker is drawn on: remember its index as
  // the fallback and, when the selected session left the list, adopt the
  // nearest row so the marker stops jumping between subagents.
  createEffect(() => {
    const index = cursorIndex();
    const row = visible()[index];
    if (!row) return;
    if (index !== untrack(lastIndex)) setLastIndex(index);
    if (row.id !== untrack(selectedID)) setSelectedID(row.id);
  });

  const counts = createMemo(() => {
    let running = 0;
    let stale = 0;
    let done = 0;
    let failed = 0;
    for (const session of items()) {
      switch (deriveStatus(session)) {
        case "done":
          done += 1;
          break;
        case "error":
          failed += 1;
          break;
        case "stale":
          stale += 1;
          break;
        case "running":
          running += 1;
          break;
        default:
          // `unknown`: finished without a recorded outcome; not counted.
          break;
      }
    }
    return { running, stale, done, failed };
  });

  const headerColor = () => themeColor("header");
  const subdued = () => themeColor("muted");
  const selected = () => themeColor("selected");
  const runningColor = () => themeColor("running");
  const doneColor = () => themeColor("done");
  const failedColor = () => themeColor("error");
  const staleColor = () => themeColor("stale");

  // Always rendered, even with zero subagents: the monitor keeps a visible
  // sidebar presence and the counters stay readable at a glance.
  return (
    <box flexDirection="column">
      {/* V1 parity: the header works as a clickable tab that collapses/expands
          the list without requiring keyboard focus. */}
      <box flexDirection="row" onMouseDown={toggleExpanded}>
        <text fg={headerColor()}>
          {`${state.prefs?.expanded ? SIDEBAR_ARROW_EXPANDED : SIDEBAR_ARROW_COLLAPSED} Subagents`}
        </text>
        <Show when={focused()}>
          <text fg={selected()}>{` ${FOCUS_INDICATOR}`}</text>
        </Show>
      </box>
      <box flexDirection="row">
        <text fg={runningColor()}>{`● ${counts().running} run`}</text>
        <text fg={subdued()}>{" · "}</text>
        <text fg={doneColor()}>{`✓ ${counts().done} done`}</text>
        <text fg={subdued()}>{" · "}</text>
        <text fg={failedColor()}>{`✕ ${counts().failed} err`}</text>
      </box>
      <Show when={counts().stale > 0}>
        <text fg={staleColor()}>{`◐ ${counts().stale} stale`}</text>
      </Show>
      <Show when={state.prefs?.expanded}>
        <For each={visible()}>
          {(item, i) => {
            const labelLines = () => wrapLabel(labelFor(item), LABEL_WIDTH, 2);
            const model = () => modelLine(item);
            const isCursor = () => focused() && cursorIndex() === i();
            // Hover brightens the row; only the keyboard cursor gets the marker.
            const isActive = () => isCursor() || hoveredID() === item.id;
            return (
              <box
                flexDirection="column"
                onMouseOver={() => setHoveredID(item.id)}
                onMouseOut={() => {
                  if (untrack(hoveredID) === item.id) setHoveredID(undefined);
                  if (pressedID === item.id) pressedID = undefined;
                }}
                onMouseDown={(event: MouseEvent) => {
                  event.stopPropagation();
                  pressedID = item.id;
                  setSelectedID(item.id);
                  setLastIndex(i());
                }}
                onMouseUp={(event: MouseEvent) => {
                  const opens = pressedID === item.id;
                  pressedID = undefined;
                  if (!opens) return;
                  event.stopPropagation();
                  context.ui.router.navigate({
                    type: "session",
                    sessionID: item.id,
                  });
                }}
              >
                <box flexDirection="row">
                  <text fg={isCursor() ? selected() : subdued()}>
                    {isCursor() ? CURSOR_MARKER : " "}
                  </text>
                  <text fg={fgFor(item)}>{`${statusMarker(item)} `}</text>
                  <text fg={isActive() ? headerColor() : fgFor(item)}>
                    {labelLines()[0] ?? ""}
                  </text>
                </box>
                <Show when={(labelLines()[1] ?? "") !== ""}>
                  <text fg={isActive() ? headerColor() : fgFor(item)}>
                    {`${LABEL_INDENT}${labelLines()[1]}`}
                  </text>
                </Show>
                <text fg={isActive() ? headerColor() : subdued()}>
                  {metaFor(item, now())}
                </text>
                <Show when={model()}>
                  <text fg={isActive() ? headerColor() : subdued()}>
                    {model()}
                  </text>
                </Show>
              </box>
            );
          }}
        </For>
      </Show>
      <Show when={focused()}>
        <text fg={subdued()}>{"j/k · enter · c · h/l · esc"}</text>
      </Show>
      <SidebarTeam sessionID={props.sessionID} />
    </box>
  );
}

const MAX_TEAM_ROWS = 6;

function teamColor(status: TeamStatus): ColorInput {
  switch (status) {
    case "running":
      return themeColor("running");
    case "blocked":
      return themeColor("stale");
    case "failed":
      return themeColor("error");
    case "done":
      return themeColor("done");
    default:
      return themeColor("muted");
  }
}

function SidebarTeam(props: { sessionID: string }) {
  const context = usePlugin();
  const filter = () => state.prefs?.teamFilter ?? "active";
  const rows = createMemo(() =>
    teamRows(context as unknown as TeamContext, props.sessionID, filter()),
  );
  const visible = createMemo(() => rows().slice(0, MAX_TEAM_ROWS));
  const counts = createMemo(() => {
    let running = 0;
    let blocked = 0;
    let inbox = 0;
    for (const row of rows()) {
      if (row.status === "running") running += 1;
      if (row.status === "blocked") blocked += 1;
      inbox += row.inbox;
    }
    return { running, blocked, inbox };
  });
  const [hoveredID, setTeamHovered] = createSignal<string | undefined>(undefined);
  const synced = new Set<string>();
  createEffect(() => {
    const store = context.data.session as unknown as {
      permission?: { sync(id: string): Promise<unknown> };
      form?: { sync(id: string): Promise<unknown> };
    };
    for (const row of visible()) {
      if (synced.has(row.id)) continue;
      synced.add(row.id);
      store.permission?.sync?.(row.id).catch(() => synced.delete(row.id));
      store.form?.sync?.(row.id).catch(() => synced.delete(row.id));
    }
  });

  async function archiveSession(row: { id: string; title: string }): Promise<void> {
    const ok = await context.ui.dialog.confirm({
      title: "Archive team session?",
      message: row.title,
    });
    if (!ok) return;
    try {
      await context.client.session.update({ sessionID: row.id, archived: true });
      context.data.session.invalidate(row.id);
      context.ui.toast.show({ title: "Archived", message: row.title, variant: "success" });
    } catch {
      context.ui.toast.show({ title: "Archive failed", message: row.title, variant: "warning" });
    }
  }

  async function messageSession(row: { id: string; title: string }): Promise<void> {
    const text = await context.ui.dialog.prompt({
      title: `Message ${row.title}`,
      placeholder: "Message for this session",
    });
    if (!text?.trim()) return;
    try {
      await context.client.session.prompt({
        sessionID: row.id,
        text: `[agent-message from ${props.sessionID}] ${text.trim()}`,
      });
      context.ui.toast.show({ title: "Message sent", message: row.title, variant: "success" });
    } catch {
      context.ui.toast.show({ title: "Message failed", message: row.title, variant: "warning" });
    }
  }

  return (
    <box flexDirection="column">
      <box flexDirection="row" onMouseDown={toggleTeamExpanded}>
        <text fg={themeColor("header")}>
          {`${state.prefs?.teamExpanded ? SIDEBAR_ARROW_EXPANDED : SIDEBAR_ARROW_COLLAPSED} Team`}
        </text>
        <Show when={rows().length > 0}>
          <text fg={themeColor("muted")}>{` ${rows().length}`}</text>
        </Show>
        <Show when={filter() === "all"}>
          <text fg={themeColor("stale")}>{" [all]"}</text>
        </Show>
      </box>
      <Show when={state.prefs?.teamExpanded}>
        <box onMouseDown={toggleTeamFilter}>
          <text fg={themeColor("muted")}>{`  filter: ${filter()} (click)`}</text>
        </box>
      </Show>
      <Show when={counts().running > 0 || counts().blocked > 0 || counts().inbox > 0}>
        <box flexDirection="row">
          <Show when={counts().running > 0}>
            <text fg={themeColor("running")}>{`● ${counts().running} run`}</text>
          </Show>
          <Show when={counts().blocked > 0}>
            <text fg={themeColor("stale")}>{` ! ${counts().blocked} wait`}</text>
          </Show>
          <Show when={counts().inbox > 0}>
            <text fg={themeColor("selected")}>{` ✉ ${counts().inbox}`}</text>
          </Show>
        </box>
      </Show>
      <Show when={state.prefs?.teamExpanded}>
        <For each={visible()}>
          {(row) => {
            const active = () => hoveredID() === row.id;
            const color = () => teamColor(row.status);
            const title = () => wrapLabel(row.title, LABEL_WIDTH - 8, 1)[0] ?? "";
            return (
              <box
                flexDirection="row"
                onMouseOver={() => setTeamHovered(row.id)}
                onMouseOut={() => {
                  if (untrack(hoveredID) === row.id) setTeamHovered(undefined);
                }}
                onMouseDown={(event: MouseEvent) => {
                  event.stopPropagation();
                  context.ui.router.navigate({
                    type: "session",
                    sessionID: row.id,
                  });
                }}
              >
                <text fg={color()}>{` ${statusSymbol(row.status)} `}</text>
                <text fg={themeColor("muted")}>{`${categoryTag(row.category)} `}</text>
                <text fg={active() ? themeColor("header") : color()}>{title()}</text>
                <Show when={row.inbox > 0}>
                  <text fg={themeColor("selected")}>{` ✉${row.inbox}`}</text>
                </Show>
                <Show when={active()}>
                  <box
                    onMouseDown={(event: MouseEvent) => {
                      event.stopPropagation();
                      void messageSession(row);
                    }}
                  >
                    <text fg={themeColor("selected")}>{" ✉"}</text>
                  </box>
                  <box
                    onMouseDown={(event: MouseEvent) => {
                      event.stopPropagation();
                      void archiveSession(row);
                    }}
                  >
                    <text fg={themeColor("error")}>{" ×"}</text>
                  </box>
                </Show>
              </box>
            );
          }}
        </For>
        <Show when={rows().length > MAX_TEAM_ROWS}>
          <text fg={themeColor("muted")}>
            {`+${rows().length - MAX_TEAM_ROWS} more · /list-agents`}
          </text>
        </Show>
      </Show>
    </box>
  );
}

function FooterSummary() {
  const all = createMemo(() => allSubagents());
  const busyCount = createMemo(
    () => all().filter((session) => isBusy(session)).length,
  );
  const failedCount = createMemo(
    () => all().filter((session) => deriveStatus(session) === "error").length,
  );
  const doneCount = createMemo(
    () => all().filter((session) => deriveStatus(session) === "done").length,
  );
  const summary = createMemo(() => {
    if (busyCount() + doneCount() + failedCount() === 0) return "";
    return `↳ ${busyCount()} run · ${doneCount()} done · ${failedCount()} err`;
  });

  return (
    <Show when={summary() !== ""}>
      <text
        fg={failedCount() > 0 ? themeColor("error") : themeColor("running")}
      >
        {summary()}
      </text>
    </Show>
  );
}

// --- plugin entry ---

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    state.context = context;

    const [prefs, setPrefs] = context.storage.store<Prefs>("prefs", {
      initial: { expanded: true, showCompleted: false, teamExpanded: true, teamFilter: "active" },
    });
    state.prefs = prefs;
    state.setPrefs = setPrefs;

    const stopEvents = context.data.listen(() => {
      requestRefresh();
    });

    // Claims appended to `sidebar.content` land after the host's built-in
    // sections; the subagent list is this plugin's only sidebar contribution.
    const releaseSidebar = context.ui.slot({
      append: "sidebar.content",
      render: (input) => <SidebarSubagents sessionID={input.sessionID} />,
    });

    const releaseFooter = context.ui.slot({
      append: "home.footer.status",
      render: () => <FooterSummary />,
    });

    requestRefresh();

    return () => {
      stopEvents?.();
      releaseSidebar?.();
      releaseFooter?.();
      state.context = null;
      state.prefs = null;
      state.setPrefs = null;
    };
  },
});