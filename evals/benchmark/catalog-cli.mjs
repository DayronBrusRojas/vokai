// Run inside an already authorized Vokai pilot only. Use its restricted process environment.
import { readCatalog } from "./catalog.mjs";
const provider = process.argv[2];
try {
  let child;
  if (provider === "antigravity") {
    const { agentProcess } = await import("/pilot/deploy/antigravity/acp.mjs");
    child = agentProcess([]);
  } else if (provider === "codex") {
    const { codexProcess } = await import("/pilot/deploy/codex/codex.mjs");
    child = codexProcess(["app-server"]);
  } else throw Error("Unsupported pilot");
  child.on("error", () => child.stdout.destroy());
  child.stdin.on("error", () => child.stdout.destroy());
  const catalog = await readCatalog(provider, child);
  console.log(
    JSON.stringify({ provider, at: new Date().toISOString(), ...catalog }),
  );
} catch {
  console.error("Catalog unavailable or unsupported");
  process.exitCode = 1;
}
