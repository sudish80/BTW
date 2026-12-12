import { createMockAdapter } from "./mock.js";
import { createOpenCodeAdapter } from "./opencode.js";
import { createClaudeTmuxAdapter } from "./claude-tmux.js";

export function createAdapter(config) {
  switch (config.agent) {
    case "mock":
      return createMockAdapter();
    case "opencode":
      return createOpenCodeAdapter({ ...config.opencode, voiceHint: config.voiceHint });
    case "claude":
      return createClaudeTmuxAdapter(config.claude);
    default:
      throw new Error(`Unknown AGENT "${config.agent}". Use mock, opencode or claude.`);
  }
}
