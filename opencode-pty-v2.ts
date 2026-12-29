/**
 * opencode-pty V2 — local wrapper.
 *
 * Upstream README documents `{ "package": "opencode-pty/v2", "options": {...} }`,
 * but OpenCode v2.0.11 forwards that spec raw to the installer, which npm
 * parses as `github:opencode-pty/v2` and refuses (EALLOWGIT). See err_695d8587.
 * Workaround: depend on the base package (package.json pins opencode-pty@0.4.0)
 * and re-export its `./v2` entry with options hardcoded here.
 */

import ptyV2 from "opencode-pty/v2";

const PTY_OPTIONS = {
  port: 4200,
  hostname: "127.0.0.1",
  autostart: false,
} as const;

export default {
  id: "opencode-pty-v2-local",

  async setup(ctx: any) {
    await (ptyV2 as any).setup({ ...ctx, options: { ...PTY_OPTIONS } });
  },
};
