// src/v2/server.ts
import { Plugin } from "@opencode/plugin";

// src/v2/plugin-id.ts
var PLUGIN_ID = "subagent-monitor";

// src/v2/server.ts
var server_default = Plugin.define({
  id: PLUGIN_ID,
  setup() {
  }
});
export {
  server_default as default
};
