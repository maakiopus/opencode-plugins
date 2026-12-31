# opencode-plugins

Maintained local OpenCode plugin forks for `maakiopus`. Public repo — no secrets, tokens, or local paths containing credentials.

## Plugins

| Directory            | Upstream                                                                                                                                                                                                                          | Status                                                                                   | Load from                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `subagent-monitor/`  | [Joaquinvesapa/sub-agent-statusline](https://github.com/Joaquinvesapa/sub-agent-statusline) @ `b8132d3f` (v2.1.2)                                                                                                                 | Fork with collapsible TEAM section (family, status colors, inbox counts, width-adaptive) | `cli.json` → `.../subagent-monitor/dist/tui.js` |
| `deepseek-hours/`    | local original (`tui.tsx`)                                                                                                                                                                                                        | Single-line sidebar peak/off-peak indicator when model contains `deepseek`               | `cli.json` → `.../deepseek-hours`               |
| `dcp/` (submodule)   | [maakiopus/opencode-dynamic-context-pruning](https://github.com/maakiopus/opencode-dynamic-context-pruning) (fork of [Tarquinen/opencode-dynamic-context-pruning](https://github.com/Tarquinen/opencode-dynamic-context-pruning)) | Pinned at `f65cca7`; own history and upstream PR path                                    | `plugins/opencode-dcp` symlink in config repo   |
| `team-awareness/`    | local original (`index.mjs`)                                                                                                                                                                                                      | V2 prompt hook injects a bounded active-session team roster into session instructions    | `opencode.json` → `.../team-awareness`          |
| `opencode-revert/`   | local original (`tui.ts`)                                                                                                                                                                                                         | Maintained here                                                                          | `cli.json` → `.../opencode-revert/tui.ts`       |
| `opencode-pty-v2.ts` | local wrapper around `opencode-pty@0.4.0`                                                                                                                                                                                         | Maintained here                                                                          | loaded via `opencode.json` / local plugins      |

Clone with submodules:

```sh
git clone --recurse-submodules git@github.com:maakiopus/opencode-plugins.git
```

Update the pinned DCP version:

```sh
git -C dcp fetch origin
git -C dcp checkout <commit>
git add dcp && git commit -m "Plugins: bump dcp submodule"
```

## Upstream workflow

`git remote -v` includes `upstream` → `https://github.com/Joaquinvesapa/sub-agent-statusline` for `subagent-monitor/`.

To pull upstream changes:

```sh
git fetch upstream
git diff HEAD..upstream/main -- subagent-monitor/src subagent-monitor/dist
```

Keep `subagent-monitor/dist/tui.js` committed: OpenCode loads the TUI entrypoint directly without a build step. Rebuild with `pnpm install && pnpm build` inside `subagent-monitor/` after source edits.

To upstream a local patch: push a branch to a fork of `Joaquinvesapa/sub-agent-statusline` and open a PR there (never push to `upstream` directly).

## Secret hygiene

- No API keys, OAuth tokens, passwords, or `.env` files in this repo.
- `.gitignore` blocks `secrets/`, `.env*`, `*.pem`, `*.key`, `*.log`.
- CI/secret scan runs before any push.
