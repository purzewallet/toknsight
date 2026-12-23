import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const output = ".pages";

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

writeFileSync(
  join(output, "_worker.js"),
  `export default {
  async fetch(request, env) {
    // Proxy every request to the full OpenNext Worker.
    return env.TOKNSIGHT_SERVER.fetch(request);
  },
};
`,
);
