// src/v2/tui.tsx
import { memo as _$memo } from "@opentui/solid";
import { createTextNode as _$createTextNode } from "@opentui/solid";
import { insertNode as _$insertNode } from "@opentui/solid";
import { createComponent as _$createComponent } from "@opentui/solid";
import { effect as _$effect } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { setProp as _$setProp } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";
import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { For, Show, createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";

// src/text-width.ts
var ELLIPSIS = "\u2026";
function isCombiningCodePoint(codePoint) {
  return codePoint >= 768 && codePoint <= 879 || codePoint >= 6832 && codePoint <= 6911 || codePoint >= 7616 && codePoint <= 7679 || codePoint >= 8400 && codePoint <= 8447 || codePoint >= 65024 && codePoint <= 65039 || codePoint >= 65056 && codePoint <= 65071;
}
function isWideCodePoint(codePoint) {
  return codePoint >= 4352 && (codePoint <= 4447 || codePoint === 9001 || codePoint === 9002 || codePoint >= 11904 && codePoint <= 42191 && codePoint !== 12351 || codePoint >= 44032 && codePoint <= 55203 || codePoint >= 63744 && codePoint <= 64255 || codePoint >= 65040 && codePoint <= 65049 || codePoint >= 65072 && codePoint <= 65135 || codePoint >= 65280 && codePoint <= 65376 || codePoint >= 65504 && codePoint <= 65510 || codePoint >= 127744 && codePoint <= 128591 || codePoint >= 128640 && codePoint <= 128767 || codePoint >= 131072 && codePoint <= 262141);
}
function characterWidth(character) {
  const codePoint = character.codePointAt(0);
  if (codePoint === void 0) return 0;
  if (codePoint === 0 || codePoint < 32 || codePoint >= 127 && codePoint < 160) {
    return 0;
  }
  if (codePoint === 8205 || isCombiningCodePoint(codePoint)) return 0;
  return isWideCodePoint(codePoint) ? 2 : 1;
}
function textColumns(value) {
  let columns = 0;
  for (const character of value) columns += characterWidth(character);
  return columns;
}
function takeColumns(value, maxColumns) {
  if (maxColumns <= 0) return "";
  let columns = 0;
  let result = "";
  for (const character of value) {
    const width = characterWidth(character);
    if (columns + width > maxColumns) break;
    columns += width;
    result += character;
  }
  return result;
}
function truncateToColumns(value, maxColumns) {
  if (maxColumns <= 0) return "";
  if (textColumns(value) <= maxColumns) return value;
  if (maxColumns <= textColumns(ELLIPSIS)) return ELLIPSIS;
  const prefix = takeColumns(
    value,
    maxColumns - textColumns(ELLIPSIS)
  ).trimEnd();
  return `${prefix}${ELLIPSIS}`;
}

// src/v2/reconcile.ts
var STALE_RUNNING_MS = 10 * 6e4;
function deriveStatus(session, now = Date.now()) {
  if (!session) return "unknown";
  if (session.live === "running") return "running";
  if (session.outcome) {
    return session.outcome === "succeeded" ? "done" : "error";
  }
  if (session.live === "idle" || session.time?.idle !== void 0) {
    return "unknown";
  }
  const updated = session.time?.updated ?? session.time?.created;
  if (updated !== void 0 && now - updated > STALE_RUNNING_MS) return "stale";
  return "running";
}
function isBusy(session, now = Date.now()) {
  return deriveStatus(session, now) === "running";
}
function isTerminal(status) {
  return status === "done" || status === "unknown";
}
var STATUS_PRIORITY = {
  running: 0,
  stale: 1,
  error: 2,
  done: 3,
  unknown: 3
};
function byPriority(a, b, now = Date.now()) {
  const diff = STATUS_PRIORITY[deriveStatus(a, now)] - STATUS_PRIORITY[deriveStatus(b, now)];
  if (diff !== 0) return diff;
  return (b.time?.updated ?? 0) - (a.time?.updated ?? 0);
}
function maxCandidates(items, showCompleted, maxDone = 3) {
  if (showCompleted) return items;
  const active = items.filter((session) => !isTerminal(deriveStatus(session)));
  const completed = items.filter(
    (session) => isTerminal(deriveStatus(session))
  );
  return [...active, ...completed.slice(0, maxDone)];
}

// src/v2/format.ts
var SIDEBAR_ROW_WIDTH = 34;
var LABEL_WIDTH = SIDEBAR_ROW_WIDTH - 5;
var LABEL_INDENT = "    ";
var CLOCK_ICON = "\uF017";
var TOKEN_ICON = "\uF51E";
var SIDEBAR_ARROW_EXPANDED = "\u25BC";
var SIDEBAR_ARROW_COLLAPSED = "\u25B6";
var FOCUS_INDICATOR = "\u25CF";
var CURSOR_MARKER = "\u203A";
function formatDuration(elapsedMs) {
  const totalSeconds = Math.max(0, Math.floor((elapsedMs ?? 0) / 1e3));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
function formatNumber(value) {
  return Math.max(0, Math.round(value)).toLocaleString("en-US");
}
function resolveTokensTotal(session) {
  const tokens = session.tokens;
  if (!tokens) return void 0;
  const input = tokens.input;
  const output = tokens.output;
  if (typeof input === "number" || typeof output === "number") {
    return Math.max(0, (input ?? 0) + (output ?? 0));
  }
  return void 0;
}
function tokensFor(session) {
  const tokens = resolveTokensTotal(session);
  if (tokens === void 0 || tokens <= 0) return void 0;
  if (tokens >= 1e6) return `${(tokens / 1e6).toFixed(1)}M tok`;
  return `${formatNumber(tokens)} tok`;
}
function statusMarker(session) {
  switch (deriveStatus(session)) {
    case "done":
      return "[\u2713]";
    case "error":
      return "[x]";
    case "stale":
      return "[~]";
    case "unknown":
      return "[-]";
    default:
      return "[ ]";
  }
}
function labelFor(session) {
  const title = typeof session.title === "string" ? session.title.trim() : "";
  const agent = typeof session.agent === "string" ? session.agent.trim() : "";
  const hasAgent = agent.length > 0 && agent !== "code";
  const mentionsAgent = hasAgent && title.toLowerCase().includes(agent.toLowerCase());
  if (title && hasAgent && !mentionsAgent) return `${title} (${agent})`;
  if (title) return title;
  return hasAgent ? agent : "subagent";
}
function elapsedFor(session, now) {
  const end = deriveStatus(session, now) === "running" ? now : session.time?.idle ?? session.time?.updated ?? now;
  return formatDuration(end - (session.time?.created ?? now));
}
function metaFor(session, now) {
  const parts = [`\u21B3 ${CLOCK_ICON} ${elapsedFor(session, now)}`];
  const tokens = tokensFor(session);
  if (tokens) parts.push(`${TOKEN_ICON} ${tokens}`);
  return `${LABEL_INDENT}${parts.join(" ")}`;
}
function modelLineFor(session, models) {
  const model = session.model;
  if (!model?.id) return void 0;
  const entry = models?.find(
    (candidate) => candidate.providerID === model.providerID && (candidate.id === model.id || candidate.modelID === model.id)
  );
  const name = entry?.name?.trim() || model.id;
  const text = model.variant ? `${name} \xB7 ${model.variant}` : name;
  return `${LABEL_INDENT}${ellipsize(text, LABEL_WIDTH)}`;
}
function ellipsize(value, width) {
  return truncateToColumns(value, width);
}
function wrapLabel(value, width, maxLines) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return [""];
  const lines = [];
  let remaining = normalized;
  while (textColumns(remaining) > width && lines.length < maxLines - 1) {
    const probe = takeColumns(remaining, width);
    const breakAt = probe.lastIndexOf(" ");
    const cut = breakAt > 0 ? breakAt : probe.length;
    if (cut <= 0) break;
    lines.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }
  lines.push(
    lines.length === maxLines - 1 ? ellipsize(remaining, Math.max(1, width)) : remaining
  );
  return lines;
}

// src/v2/plugin-id.ts
var PLUGIN_ID = "subagent-monitor";

// src/v2/selection.ts
function selectionIndex(rows, selectedID2, lastIndex2) {
  if (rows.length === 0) return -1;
  if (selectedID2 !== void 0) {
    const index = rows.findIndex((row) => row.id === selectedID2);
    if (index >= 0) return index;
  }
  return Math.max(0, Math.min(rows.length - 1, lastIndex2));
}
function moveSelection(rows, selectedID2, lastIndex2, delta) {
  const current = selectionIndex(rows, selectedID2, lastIndex2);
  if (current < 0) return void 0;
  const index = Math.max(0, Math.min(rows.length - 1, current + delta));
  const row = rows[index];
  return row ? { id: row.id, index } : void 0;
}
function selectionTarget(rows, selectedID2, lastIndex2) {
  const index = selectionIndex(rows, selectedID2, lastIndex2);
  return index < 0 ? void 0 : rows[index];
}

// src/v2/theme.ts
var THEME_TOKENS = {
  header: { path: "text.base", fallback: "#eeffff" },
  muted: { path: "text.muted", fallback: "#546e7a" },
  selected: { path: "text.action.primary.selected", fallback: "#82aaff" },
  running: { path: "text.feedback.warning.base", fallback: "#ffcb6b" },
  done: { path: "text.feedback.success.base", fallback: "#c3e88d" },
  error: { path: "text.feedback.error.base", fallback: "#f07178" },
  stale: { path: "text.feedback.info.base", fallback: "#c792ea" }
};
function isColor(value) {
  if (typeof value === "string") return value.length > 0;
  if (typeof value !== "object" || value === null) return false;
  const buffer = value.buffer;
  return ArrayBuffer.isView(buffer) || Array.isArray(buffer);
}
function resolveColor(theme, tokenPath, fallback) {
  try {
    const value = tokenPath.split(".").reduce(
      (acc, key) => acc?.[key],
      theme
    );
    return isColor(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

// src/v2/team.ts
var ACTIVE_WINDOW_MS = 2 * 60 * 60 * 1e3;
var JUNK_TITLE = /^(?:greeting|hi|hello|test)$|\(fork #\d+\)|^#btw\s/i;
var CATEGORY_TAG = {
  parent: "P",
  sibling: "S",
  "other root": "~"
};
function categoryTag(category) {
  return CATEGORY_TAG[category];
}
function statusSymbol(status) {
  switch (status) {
    case "running":
      return "\u25CF";
    case "blocked":
      return "!";
    case "failed":
      return "\u2715";
    case "done":
      return "\u2713";
    default:
      return "\u25CB";
  }
}
function deriveTeamStatus(context, id) {
  const store = context.data.session;
  if ((store.permission?.list(id)?.length ?? 0) > 0) return "blocked";
  if ((store.form?.list(id)?.length ?? 0) > 0) return "blocked";
  const raw = String(store.status(id) ?? "").toLowerCase();
  if (raw.includes("fail") || raw.includes("error")) return "failed";
  if (raw.includes("run") || raw.includes("busy")) return "running";
  if (raw.includes("done") || raw.includes("complete")) return "done";
  return "idle";
}
function isActive(session, status, inbox, now) {
  if (session.time?.archived != null) return false;
  if (JUNK_TITLE.test(session.title?.trim() ?? "")) return false;
  if (status === "running" || inbox > 0) return true;
  return now - (session.time?.updated ?? 0) <= ACTIVE_WINDOW_MS;
}
function teamRows(context, focusID, filter = "active") {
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
      now
    );
  });
  const byCreated = (a, b) => (a.time?.created ?? 0) - (b.time?.created ?? 0);
  const rows = [];
  if (self.parentID) {
    const parent = store.get(self.parentID);
    if (parent) rows.push({ session: parent, category: "parent" });
    rows.push(
      ...all.filter((s) => s.parentID === self.parentID && s.id !== self.parentID).sort(byCreated).map((session) => ({ session, category: "sibling" }))
    );
  } else {
    rows.push(
      ...all.filter((s) => !s.parentID && s.time?.archived == null).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0)).map((session) => ({ session, category: "other root" }))
    );
  }
  return rows.map(({ session, category }) => ({
    id: session.id,
    category,
    title: session.title?.trim() || session.id,
    status: deriveTeamStatus(context, session.id),
    inbox: store.pending?.list(session.id)?.length ?? 0
  }));
}

// src/v2/tui.tsx
var REFRESH_COALESCE_MS = 200;
var ELAPSED_TICK_MS = 1e3;
var MAX_DONE_ROWS = 3;
var state = {
  context: null,
  prefs: null,
  setPrefs: null
};
var [tick, setTick] = createSignal(0);
var [focused, setFocused] = createSignal(false);
var [selectedID, setSelectedID] = createSignal(void 0);
var [lastIndex, setLastIndex] = createSignal(0);
var [activeSessionID, setActiveSessionID] = createSignal(void 0);
var [hoveredID, setHoveredID] = createSignal(void 0);
var pressedID;
var lastRefreshAt = 0;
function requestRefresh() {
  const now = Date.now();
  if (now - lastRefreshAt < REFRESH_COALESCE_MS) return;
  lastRefreshAt = now;
  setTick((value) => value + 1);
}
function toV2Session(session, live) {
  if (!session) return void 0;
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
    time: session.time
  };
}
function liveStatus(context, sessionID) {
  try {
    const status = context.data.session.status?.(sessionID);
    return status === "running" || status === "idle" ? status : void 0;
  } catch {
    return void 0;
  }
}
function childrenOf(sessionID) {
  const context = state.context;
  tick();
  if (!context || !sessionID) return [];
  try {
    return (context.data.session.family(sessionID) ?? []).map((id) => toV2Session(context.data.session.get(id), liveStatus(context, id))).filter((session) => Boolean(session && session.parentID)).sort((a, b) => byPriority(a, b));
  } catch {
    return [];
  }
}
function allSubagents() {
  const context = state.context;
  tick();
  if (!context) return [];
  try {
    return (context.data.session.list() ?? []).map((session) => toV2Session(session, liveStatus(context, session.id))).filter((session) => Boolean(session && session.parentID));
  } catch {
    return [];
  }
}
function modelLine(session) {
  if (!session.model) return void 0;
  let models;
  try {
    models = state.context?.data.location.model.list(session.location);
  } catch {
    models = void 0;
  }
  return modelLineFor(session, models);
}
function themeColor(name) {
  const token = THEME_TOKENS[name];
  return resolveColor(state.context?.theme, token.path, token.fallback);
}
function fgFor(session) {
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
function mutatePrefs(mutation) {
  if (!state.setPrefs) return;
  void state.setPrefs(mutation).catch(() => {
  });
}
function toggleExpanded() {
  mutatePrefs((draft) => {
    draft.expanded = !draft.expanded;
  });
}
function toggleCompleted() {
  mutatePrefs((draft) => {
    draft.showCompleted = !draft.showCompleted;
  });
}
function toggleTeamExpanded() {
  mutatePrefs((draft) => {
    draft.teamExpanded = !draft.teamExpanded;
  });
}
function toggleTeamFilter() {
  mutatePrefs((draft) => {
    draft.teamFilter = draft.teamFilter === "active" ? "all" : "active";
  });
}
function globalCommands() {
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
      }
    },
    // Palette-only entries: no key binding, so they never capture typing and
    // need no focus guard.
    {
      id: `${PLUGIN_ID}.palette.history`,
      title: "Subagents: Toggle completed history",
      group: "Subagents",
      bind: false,
      palette: true,
      run: toggleCompleted
    },
    {
      id: `${PLUGIN_ID}.palette.monitor`,
      title: "Subagents: Toggle monitor",
      group: "Subagents",
      bind: false,
      palette: true,
      run: toggleExpanded
    },
    {
      id: `${PLUGIN_ID}.palette.team-filter`,
      title: "Team: Toggle active/all filter",
      group: "Team",
      bind: false,
      palette: true,
      run: toggleTeamFilter
    },
    {
      id: `${PLUGIN_ID}.palette.team-monitor`,
      title: "Team: Toggle management pane",
      group: "Team",
      bind: false,
      palette: true,
      run: toggleTeamExpanded
    }
  ];
}
function listCommands(context, rows) {
  const move = (delta) => {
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
    context.ui.router.navigate({
      type: "session",
      sessionID: target.id
    });
  };
  return [{
    id: `${PLUGIN_ID}.up`,
    bind: "k",
    run: () => move(-1)
  }, {
    id: `${PLUGIN_ID}.down`,
    bind: "j",
    run: () => move(1)
  }, {
    id: `${PLUGIN_ID}.open`,
    bind: "enter",
    run: openCursor
  }, {
    id: `${PLUGIN_ID}.history`,
    title: "Toggle completed subagent history",
    group: "Subagents",
    bind: "c",
    run: () => {
      if (!focused()) return false;
      toggleCompleted();
    }
  }, {
    id: `${PLUGIN_ID}.collapse`,
    title: "Collapse subagent monitor",
    group: "Subagents",
    bind: "h",
    run: () => {
      if (!focused()) return false;
      mutatePrefs((draft) => {
        draft.expanded = false;
      });
    }
  }, {
    id: `${PLUGIN_ID}.expand`,
    title: "Expand subagent monitor",
    group: "Subagents",
    bind: "l",
    run: () => {
      if (!focused()) return false;
      mutatePrefs((draft) => {
        draft.expanded = true;
      });
    }
  }, {
    id: `${PLUGIN_ID}.unfocus`,
    bind: "escape",
    run: () => {
      if (!focused()) return false;
      setFocused(false);
    }
  }];
}
function useKeymapLayer(context, rows) {
  try {
    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: globalCommands()
    }));
    context.keymap.layer(() => ({
      enabled: focused,
      priority: 100,
      commands: listCommands(context, rows)
    }));
  } catch {
  }
}
function SidebarSubagents(props) {
  const context = usePlugin();
  const items = createMemo(() => childrenOf(props.sessionID));
  const visible = createMemo(() => maxCandidates(items(), state.prefs?.showCompleted ?? false, MAX_DONE_ROWS));
  useKeymapLayer(context, visible);
  createEffect(() => {
    const sessionID = props.sessionID;
    if (!sessionID) return;
    if (untrack(activeSessionID) !== sessionID) {
      setSelectedID(void 0);
      setLastIndex(0);
    }
    setActiveSessionID(sessionID);
    context.data.session.sync(sessionID).catch(() => {
    });
    requestRefresh();
  });
  const [now, setNow] = createSignal(Date.now());
  createEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ELAPSED_TICK_MS);
    onCleanup(() => clearInterval(timer));
  });
  const cursorIndex = createMemo(() => selectionIndex(visible(), selectedID(), lastIndex()));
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
          break;
      }
    }
    return {
      running,
      stale,
      done,
      failed
    };
  });
  const headerColor = () => themeColor("header");
  const subdued = () => themeColor("muted");
  const selected = () => themeColor("selected");
  const runningColor = () => themeColor("running");
  const doneColor = () => themeColor("done");
  const failedColor = () => themeColor("error");
  const staleColor = () => themeColor("stale");
  return (() => {
    var _el$ = _$createElement("box"), _el$2 = _$createElement("box"), _el$3 = _$createElement("text"), _el$5 = _$createElement("box"), _el$6 = _$createElement("text"), _el$7 = _$createElement("text"), _el$9 = _$createElement("text"), _el$0 = _$createElement("text"), _el$10 = _$createElement("text");
    _$insertNode(_el$, _el$2);
    _$insertNode(_el$, _el$5);
    _$setProp(_el$, "flexDirection", "column");
    _$insertNode(_el$2, _el$3);
    _$setProp(_el$2, "flexDirection", "row");
    _$setProp(_el$2, "onMouseDown", toggleExpanded);
    _$insert(_el$3, () => `${state.prefs?.expanded ? SIDEBAR_ARROW_EXPANDED : SIDEBAR_ARROW_COLLAPSED} Subagents`);
    _$insert(_el$2, _$createComponent(Show, {
      get when() {
        return focused();
      },
      get children() {
        var _el$4 = _$createElement("text");
        _$insert(_el$4, ` ${FOCUS_INDICATOR}`);
        _$effect((_$p) => _$setProp(_el$4, "fg", selected(), _$p));
        return _el$4;
      }
    }), null);
    _$insertNode(_el$5, _el$6);
    _$insertNode(_el$5, _el$7);
    _$insertNode(_el$5, _el$9);
    _$insertNode(_el$5, _el$0);
    _$insertNode(_el$5, _el$10);
    _$setProp(_el$5, "flexDirection", "row");
    _$insert(_el$6, () => `\u25CF ${counts().running} run`);
    _$insertNode(_el$7, _$createTextNode(` \xB7 `));
    _$insert(_el$9, () => `\u2713 ${counts().done} done`);
    _$insertNode(_el$0, _$createTextNode(` \xB7 `));
    _$insert(_el$10, () => `\u2715 ${counts().failed} err`);
    _$insert(_el$, _$createComponent(Show, {
      get when() {
        return counts().stale > 0;
      },
      get children() {
        var _el$11 = _$createElement("text");
        _$insert(_el$11, () => `\u25D0 ${counts().stale} stale`);
        _$effect((_$p) => _$setProp(_el$11, "fg", staleColor(), _$p));
        return _el$11;
      }
    }), null);
    _$insert(_el$, _$createComponent(Show, {
      get when() {
        return state.prefs?.expanded;
      },
      get children() {
        return _$createComponent(For, {
          get each() {
            return visible();
          },
          children: (item, i) => {
            const labelLines = () => wrapLabel(labelFor(item), LABEL_WIDTH, 2);
            const model = () => modelLine(item);
            const isCursor = () => focused() && cursorIndex() === i();
            const isActive2 = () => isCursor() || hoveredID() === item.id;
            return (() => {
              var _el$14 = _$createElement("box"), _el$15 = _$createElement("box"), _el$16 = _$createElement("text"), _el$17 = _$createElement("text"), _el$18 = _$createElement("text"), _el$20 = _$createElement("text");
              _$insertNode(_el$14, _el$15);
              _$insertNode(_el$14, _el$20);
              _$setProp(_el$14, "flexDirection", "column");
              _$setProp(_el$14, "onMouseOver", () => setHoveredID(item.id));
              _$setProp(_el$14, "onMouseOut", () => {
                if (untrack(hoveredID) === item.id) setHoveredID(void 0);
                if (pressedID === item.id) pressedID = void 0;
              });
              _$setProp(_el$14, "onMouseDown", (event) => {
                event.stopPropagation();
                pressedID = item.id;
                setSelectedID(item.id);
                setLastIndex(i());
              });
              _$setProp(_el$14, "onMouseUp", (event) => {
                const opens = pressedID === item.id;
                pressedID = void 0;
                if (!opens) return;
                event.stopPropagation();
                context.ui.router.navigate({
                  type: "session",
                  sessionID: item.id
                });
              });
              _$insertNode(_el$15, _el$16);
              _$insertNode(_el$15, _el$17);
              _$insertNode(_el$15, _el$18);
              _$setProp(_el$15, "flexDirection", "row");
              _$insert(_el$16, () => isCursor() ? CURSOR_MARKER : " ");
              _$insert(_el$17, () => `${statusMarker(item)} `);
              _$insert(_el$18, () => labelLines()[0] ?? "");
              _$insert(_el$14, _$createComponent(Show, {
                get when() {
                  return (labelLines()[1] ?? "") !== "";
                },
                get children() {
                  var _el$19 = _$createElement("text");
                  _$insert(_el$19, () => `${LABEL_INDENT}${labelLines()[1]}`);
                  _$effect((_$p) => _$setProp(_el$19, "fg", isActive2() ? headerColor() : fgFor(item), _$p));
                  return _el$19;
                }
              }), _el$20);
              _$insert(_el$20, () => metaFor(item, now()));
              _$insert(_el$14, _$createComponent(Show, {
                get when() {
                  return model();
                },
                get children() {
                  var _el$21 = _$createElement("text");
                  _$insert(_el$21, model);
                  _$effect((_$p) => _$setProp(_el$21, "fg", isActive2() ? headerColor() : subdued(), _$p));
                  return _el$21;
                }
              }), null);
              _$effect((_p$) => {
                var _v$7 = isCursor() ? selected() : subdued(), _v$8 = fgFor(item), _v$9 = isActive2() ? headerColor() : fgFor(item), _v$0 = isActive2() ? headerColor() : subdued();
                _v$7 !== _p$.e && (_p$.e = _$setProp(_el$16, "fg", _v$7, _p$.e));
                _v$8 !== _p$.t && (_p$.t = _$setProp(_el$17, "fg", _v$8, _p$.t));
                _v$9 !== _p$.a && (_p$.a = _$setProp(_el$18, "fg", _v$9, _p$.a));
                _v$0 !== _p$.o && (_p$.o = _$setProp(_el$20, "fg", _v$0, _p$.o));
                return _p$;
              }, {
                e: void 0,
                t: void 0,
                a: void 0,
                o: void 0
              });
              return _el$14;
            })();
          }
        });
      }
    }), null);
    _$insert(_el$, _$createComponent(Show, {
      get when() {
        return focused();
      },
      get children() {
        var _el$12 = _$createElement("text");
        _$insertNode(_el$12, _$createTextNode(`j/k \xB7 enter \xB7 c \xB7 h/l \xB7 esc`));
        _$effect((_$p) => _$setProp(_el$12, "fg", subdued(), _$p));
        return _el$12;
      }
    }), null);
    _$insert(_el$, _$createComponent(SidebarTeam, {
      get sessionID() {
        return props.sessionID;
      }
    }), null);
    _$effect((_p$) => {
      var _v$ = headerColor(), _v$2 = runningColor(), _v$3 = subdued(), _v$4 = doneColor(), _v$5 = subdued(), _v$6 = failedColor();
      _v$ !== _p$.e && (_p$.e = _$setProp(_el$3, "fg", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp(_el$6, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp(_el$7, "fg", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = _$setProp(_el$9, "fg", _v$4, _p$.o));
      _v$5 !== _p$.i && (_p$.i = _$setProp(_el$0, "fg", _v$5, _p$.i));
      _v$6 !== _p$.n && (_p$.n = _$setProp(_el$10, "fg", _v$6, _p$.n));
      return _p$;
    }, {
      e: void 0,
      t: void 0,
      a: void 0,
      o: void 0,
      i: void 0,
      n: void 0
    });
    return _el$;
  })();
}
var MAX_TEAM_ROWS = 6;
function teamColor(status) {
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
function SidebarTeam(props) {
  const context = usePlugin();
  const filter = () => state.prefs?.teamFilter ?? "active";
  const rows = createMemo(() => teamRows(context, props.sessionID, filter()));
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
    return {
      running,
      blocked,
      inbox
    };
  });
  const [hoveredID2, setTeamHovered] = createSignal(void 0);
  const synced = /* @__PURE__ */ new Set();
  createEffect(() => {
    const store = context.data.session;
    for (const row of visible()) {
      if (synced.has(row.id)) continue;
      synced.add(row.id);
      store.permission?.sync?.(row.id).catch(() => synced.delete(row.id));
      store.form?.sync?.(row.id).catch(() => synced.delete(row.id));
    }
  });
  async function archiveSession(row) {
    const ok = await context.ui.dialog.confirm({
      title: "Archive team session?",
      message: row.title
    });
    if (!ok) return;
    try {
      await context.client.session.update({
        sessionID: row.id,
        archived: true
      });
      context.data.session.invalidate(row.id);
      context.ui.toast.show({
        title: "Archived",
        message: row.title,
        variant: "success"
      });
    } catch {
      context.ui.toast.show({
        title: "Archive failed",
        message: row.title,
        variant: "warning"
      });
    }
  }
  async function messageSession(row) {
    const text = await context.ui.dialog.prompt({
      title: `Message ${row.title}`,
      placeholder: "Message for this session"
    });
    if (!text?.trim()) return;
    try {
      await context.client.session.prompt({
        sessionID: row.id,
        text: `[agent-message from ${props.sessionID}] ${text.trim()}`
      });
      context.ui.toast.show({
        title: "Message sent",
        message: row.title,
        variant: "success"
      });
    } catch {
      context.ui.toast.show({
        title: "Message failed",
        message: row.title,
        variant: "warning"
      });
    }
  }
  return (() => {
    var _el$22 = _$createElement("box"), _el$23 = _$createElement("box"), _el$24 = _$createElement("text");
    _$insertNode(_el$22, _el$23);
    _$setProp(_el$22, "flexDirection", "column");
    _$insertNode(_el$23, _el$24);
    _$setProp(_el$23, "flexDirection", "row");
    _$setProp(_el$23, "onMouseDown", toggleTeamExpanded);
    _$insert(_el$24, () => `${state.prefs?.teamExpanded ? SIDEBAR_ARROW_EXPANDED : SIDEBAR_ARROW_COLLAPSED} Team`);
    _$insert(_el$23, _$createComponent(Show, {
      get when() {
        return rows().length > 0;
      },
      get children() {
        var _el$25 = _$createElement("text");
        _$insert(_el$25, () => ` ${rows().length}`);
        _$effect((_$p) => _$setProp(_el$25, "fg", themeColor("muted"), _$p));
        return _el$25;
      }
    }), null);
    _$insert(_el$23, _$createComponent(Show, {
      get when() {
        return filter() === "all";
      },
      get children() {
        var _el$26 = _$createElement("text");
        _$insertNode(_el$26, _$createTextNode(` [all]`));
        _$effect((_$p) => _$setProp(_el$26, "fg", themeColor("stale"), _$p));
        return _el$26;
      }
    }), null);
    _$insert(_el$22, _$createComponent(Show, {
      get when() {
        return state.prefs?.teamExpanded;
      },
      get children() {
        var _el$28 = _$createElement("box"), _el$29 = _$createElement("text");
        _$insertNode(_el$28, _el$29);
        _$setProp(_el$28, "onMouseDown", toggleTeamFilter);
        _$insert(_el$29, () => `  filter: ${filter()} (click)`);
        _$effect((_$p) => _$setProp(_el$29, "fg", themeColor("muted"), _$p));
        return _el$28;
      }
    }), null);
    _$insert(_el$22, _$createComponent(Show, {
      get when() {
        return counts().running > 0 || counts().blocked > 0 || counts().inbox > 0;
      },
      get children() {
        var _el$30 = _$createElement("box");
        _$setProp(_el$30, "flexDirection", "row");
        _$insert(_el$30, _$createComponent(Show, {
          get when() {
            return counts().running > 0;
          },
          get children() {
            var _el$31 = _$createElement("text");
            _$insert(_el$31, () => `\u25CF ${counts().running} run`);
            _$effect((_$p) => _$setProp(_el$31, "fg", themeColor("running"), _$p));
            return _el$31;
          }
        }), null);
        _$insert(_el$30, _$createComponent(Show, {
          get when() {
            return counts().blocked > 0;
          },
          get children() {
            var _el$32 = _$createElement("text");
            _$insert(_el$32, () => ` ! ${counts().blocked} wait`);
            _$effect((_$p) => _$setProp(_el$32, "fg", themeColor("stale"), _$p));
            return _el$32;
          }
        }), null);
        _$insert(_el$30, _$createComponent(Show, {
          get when() {
            return counts().inbox > 0;
          },
          get children() {
            var _el$33 = _$createElement("text");
            _$insert(_el$33, () => ` \u2709 ${counts().inbox}`);
            _$effect((_$p) => _$setProp(_el$33, "fg", themeColor("selected"), _$p));
            return _el$33;
          }
        }), null);
        return _el$30;
      }
    }), null);
    _$insert(_el$22, _$createComponent(Show, {
      get when() {
        return state.prefs?.teamExpanded;
      },
      get children() {
        return [_$createComponent(For, {
          get each() {
            return visible();
          },
          children: (row) => {
            const active = () => hoveredID2() === row.id;
            const color = () => teamColor(row.status);
            const title = () => wrapLabel(row.title, LABEL_WIDTH - 8, 1)[0] ?? "";
            return (() => {
              var _el$35 = _$createElement("box"), _el$36 = _$createElement("text"), _el$37 = _$createElement("text"), _el$38 = _$createElement("text");
              _$insertNode(_el$35, _el$36);
              _$insertNode(_el$35, _el$37);
              _$insertNode(_el$35, _el$38);
              _$setProp(_el$35, "flexDirection", "row");
              _$setProp(_el$35, "onMouseOver", () => setTeamHovered(row.id));
              _$setProp(_el$35, "onMouseOut", () => {
                if (untrack(hoveredID2) === row.id) setTeamHovered(void 0);
              });
              _$setProp(_el$35, "onMouseDown", (event) => {
                event.stopPropagation();
                context.ui.router.navigate({
                  type: "session",
                  sessionID: row.id
                });
              });
              _$insert(_el$36, () => ` ${statusSymbol(row.status)} `);
              _$insert(_el$37, () => `${categoryTag(row.category)} `);
              _$insert(_el$38, title);
              _$insert(_el$35, _$createComponent(Show, {
                get when() {
                  return row.inbox > 0;
                },
                get children() {
                  var _el$39 = _$createElement("text");
                  _$insert(_el$39, () => ` \u2709${row.inbox}`);
                  _$effect((_$p) => _$setProp(_el$39, "fg", themeColor("selected"), _$p));
                  return _el$39;
                }
              }), null);
              _$insert(_el$35, _$createComponent(Show, {
                get when() {
                  return active();
                },
                get children() {
                  return [(() => {
                    var _el$40 = _$createElement("box"), _el$41 = _$createElement("text");
                    _$insertNode(_el$40, _el$41);
                    _$setProp(_el$40, "onMouseDown", (event) => {
                      event.stopPropagation();
                      void messageSession(row);
                    });
                    _$insertNode(_el$41, _$createTextNode(` \u2709`));
                    _$effect((_$p) => _$setProp(_el$41, "fg", themeColor("selected"), _$p));
                    return _el$40;
                  })(), (() => {
                    var _el$43 = _$createElement("box"), _el$44 = _$createElement("text");
                    _$insertNode(_el$43, _el$44);
                    _$setProp(_el$43, "onMouseDown", (event) => {
                      event.stopPropagation();
                      void archiveSession(row);
                    });
                    _$insertNode(_el$44, _$createTextNode(` \xD7`));
                    _$effect((_$p) => _$setProp(_el$44, "fg", themeColor("error"), _$p));
                    return _el$43;
                  })()];
                }
              }), null);
              _$effect((_p$) => {
                var _v$1 = color(), _v$10 = themeColor("muted"), _v$11 = active() ? themeColor("header") : color();
                _v$1 !== _p$.e && (_p$.e = _$setProp(_el$36, "fg", _v$1, _p$.e));
                _v$10 !== _p$.t && (_p$.t = _$setProp(_el$37, "fg", _v$10, _p$.t));
                _v$11 !== _p$.a && (_p$.a = _$setProp(_el$38, "fg", _v$11, _p$.a));
                return _p$;
              }, {
                e: void 0,
                t: void 0,
                a: void 0
              });
              return _el$35;
            })();
          }
        }), _$createComponent(Show, {
          get when() {
            return rows().length > MAX_TEAM_ROWS;
          },
          get children() {
            var _el$34 = _$createElement("text");
            _$insert(_el$34, () => `+${rows().length - MAX_TEAM_ROWS} more \xB7 /list-agents`);
            _$effect((_$p) => _$setProp(_el$34, "fg", themeColor("muted"), _$p));
            return _el$34;
          }
        })];
      }
    }), null);
    _$effect((_$p) => _$setProp(_el$24, "fg", themeColor("header"), _$p));
    return _el$22;
  })();
}
function FooterSummary() {
  const all = createMemo(() => allSubagents());
  const busyCount = createMemo(() => all().filter((session) => isBusy(session)).length);
  const failedCount = createMemo(() => all().filter((session) => deriveStatus(session) === "error").length);
  const doneCount = createMemo(() => all().filter((session) => deriveStatus(session) === "done").length);
  const summary = createMemo(() => {
    if (busyCount() + doneCount() + failedCount() === 0) return "";
    return `\u21B3 ${busyCount()} run \xB7 ${doneCount()} done \xB7 ${failedCount()} err`;
  });
  return _$createComponent(Show, {
    get when() {
      return summary() !== "";
    },
    get children() {
      var _el$46 = _$createElement("text");
      _$insert(_el$46, summary);
      _$effect((_$p) => _$setProp(_el$46, "fg", failedCount() > 0 ? themeColor("error") : themeColor("running"), _$p));
      return _el$46;
    }
  });
}
var tui_default = Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    state.context = context;
    const [prefs, setPrefs] = context.storage.store("prefs", {
      initial: {
        expanded: true,
        showCompleted: false,
        teamExpanded: true,
        teamFilter: "active"
      }
    });
    state.prefs = prefs;
    state.setPrefs = setPrefs;
    const stopEvents = context.data.listen(() => {
      requestRefresh();
    });
    const releaseSidebar = context.ui.slot({
      append: "sidebar.content",
      render: (input) => _$createComponent(SidebarSubagents, {
        get sessionID() {
          return input.sessionID;
        }
      })
    });
    const releaseFooter = context.ui.slot({
      append: "home.footer.status",
      render: () => _$createComponent(FooterSummary, {})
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
  }
});
export {
  tui_default as default
};
