# Fork notes — subagent-monitor

- Upstream: https://github.com/Joaquinvesapa/sub-agent-statusline
- Baseline: `b8132d3f870356fe68e00852ac43eafde35574ae` (v2.1.2, `package.json`)
- License: MIT (see `LICENSE`)
- V2 TUI entrypoint: `dist/tui.js` (built from `src/v2/index.ts`)
- TUI host path: `~/.config/opencode/plugins/subagent-monitor/tui.ts` re-exports this directory's `dist/tui.js`

## Local changes

Baseline copy, no source patches yet. Planned: add a collapsible TEAM section reading the same `context.data.session` store used by `jabr/opencode-team-plugin` (family, `blocked:*` status, `inbox:N`), with theme colors.

## Build

```sh
cd subagent-monitor
pnpm install
pnpm build
```
