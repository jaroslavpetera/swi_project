// C10 — zastavení procesu: po SIGINT/SIGTERM se v logu objeví shutdown_requested i shutdown_complete
// a proces skončí sám (kód 0). Spouští se stejně jako `npm run start` (tsx CLI), protože právě tam
// exit-hook Prismy 5 dříve ukončil proces kódem 130 bez shutdown_complete.
// Windows: signál z kill() proces ukončí okamžitě, test tam nemá smysl (viz C10, NOT VERIFIED).
import { describe, it, expect } from "vitest";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsxCli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
  });
}

async function runAndStop(signal: "SIGINT" | "SIGTERM") {
  const port = await freePort();
  const child = spawn(process.execPath, [tsxCli, "src/index.ts"], {
    cwd: root,
    // Worker expirace vypnutý: test sdílí DB s ostatními soubory a nesmí jim expirovat žádosti.
    env: { ...process.env, PORT: String(port), APPROVAL_EXPIRY_INTERVAL_MS: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));

  const deadline = Date.now() + 15_000;
  while (!output.includes('"event":"startup"')) {
    if (Date.now() > deadline) throw new Error(`aplikace nenastartovala:\n${output}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  // Dotaz do DB, aby se Prisma skutečně připojila (exit-hooky se registrují s enginem).
  const res = await fetch(`http://127.0.0.1:${port}/menu-items`);
  expect(res.status).toBe(200);

  child.kill(signal);
  const code = await exited;
  const events = output
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .map((l) => JSON.parse(l).event);
  return { code, events };
}

describe.skipIf(process.platform === "win32")("C10 — zastavení procesu (npm run start)", () => {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    it(`${signal}: shutdown_requested → shutdown_complete, kód 0`, async () => {
      const { code, events } = await runAndStop(signal);
      expect(events).toEqual(["startup", "shutdown_requested", "shutdown_complete"]);
      expect(code).toBe(0);
    }, 30_000);
  }
});
