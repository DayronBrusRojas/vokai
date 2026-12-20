import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createAgentHandler } from "../shared/pilot-handler.mjs";
import {
  checkSession as defaultCheckSession,
  cliVersion,
  runClaude,
} from "./claude.mjs";

/**
 * Private Claude Code handler on the shared agent route. Vokai never starts a
 * Claude sign-in: the operator runs `claude auth login` inside this container,
 * so `/login/start` is absent. Claude Code reports no remaining quota.
 */
export function createClaudeHandler({
  runTurn = runClaude,
  checkSession = defaultCheckSession,
  version,
  ...options
}) {
  return createAgentHandler({
    readModels: async () =>
      (process.env.VOKAI_CLAUDE_MODELS ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ...options,
    harness: { name: "claude-code", version },
    runTurn,
    checkSession,
  });
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const token = Buffer.from(process.env.VOKAI_AGENT_PILOT_TOKEN ?? "");
  if (token.length === 0) process.exit(0);
  if (token.length < 32) throw new Error("Missing pilot service token");
  const server = createServer(
    createClaudeHandler({ token, version: await cliVersion() }),
  );
  server.requestTimeout = 20_000;
  server.listen(3814, "0.0.0.0");
}
