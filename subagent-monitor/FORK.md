# Fork notes — subagent-monitor

- Upstream: https://github.com/Joaquinvesapa/sub-agent-statusline
- Baseline: `b8132d3f870356fe68e00852ac43eafde35574ae` (v2.1.2, `package.json`)
- License: MIT (see `LICENSE`)
- V2 TUI entrypoint: `dist/tui.js` (built from `src/v2/index.ts`)
- TUI host path: `~/.config/opencode/plugins/subagent-monitor/tui.ts` re-exports this directory's `dist/tui.js`

## Local changes

- Added `src/v2/team.ts` + `SidebarTeam` in `src/v2/tui.tsx`: collapsible `Team` section below `Subagents`.
- Reads the same `context.data.session` store as `jabr/opencode-team-plugin`: parent, siblings, other roots in the same project, `blocked:permission`/`blocked:form`, status colors via `THEME_TOKENS`, and `inbox:N` badges.
- `Prefs` gained `teamExpanded` (default true) and `teamFilter` (default `active`, hides stale/junk roots); first 6 active rows shown with a muted `+N view more` button to reveal up to 16 (`show less` to return).
- Click header arrow to collapse/expand, click row to open session. No extra key bindings or hover buttons, so prompt typing (`a`, `m`, `enter`) is never intercepted.
- `dist/tui.js` rebuilt; `vitest run` passes (225 tests).

## Build

```sh
cd subagent-monitor
pnpm install
pnpm build   # or ./node_modules/.bin/tsup with existing deps
pnpm test
```
