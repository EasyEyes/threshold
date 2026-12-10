import { execSync, spawn, type ChildProcess } from "child_process";
import { closeSync, openSync } from "fs";
import * as http from "http";
import * as net from "net";

export interface DevServerOptions {
  port: number;
  experimentName?: string;
  cwd?: string;
  logFile?: string;
  strictPort?: boolean;
  development?: boolean;
  /**
   * Reclaim the port by killing its current occupant before spawning.
   * Default true (test suites rely on it after a crashed run); ad-hoc runs
   * that picked a free port pass false so a stranger's dev server is safe.
   */
  reclaimPort?: boolean;
}

/** A port nothing is listening on, reserved by binding :0 and released. */
export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      const port = typeof address === "object" && address ? address.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error("no port"))));
    });
  });
}

/** True when something is LISTENING on `port`. Only listeners conflict with
 *  a dev server: ephemeral port numbers are also used by unrelated outgoing
 *  connections (browser, Node), which a bare `lsof -ti:PORT` would match. */
export function portInUse(port: number): boolean {
  try {
    const out = execSync(`lsof -ti TCP:${port} -sTCP:LISTEN`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.trim() !== "";
  } catch {
    return false;
  }
}

export function pollUrl(
  url: string,
  intervalMs: number,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      http
        .get(url, (res) => {
          if (res.statusCode && res.statusCode < 400) resolve();
          else retry();
          res.resume();
        })
        .on("error", retry);
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs)
        reject(new Error(`Timeout waiting for ${url}`));
      else setTimeout(check, intervalMs);
    };
    check();
  });
}

function killGroup(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(-pid, sig);
  } catch {
    try {
      process.kill(pid, sig);
    } catch {}
  }
}

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Kill a detached server's whole group, escalating if SIGTERM is ignored. */
export async function killProcessTree(
  pid: number,
  { graceMs = 1500 }: { graceMs?: number } = {},
): Promise<void> {
  if (!groupAlive(pid)) return;
  killGroup(pid, "SIGTERM");
  const start = Date.now();
  while (groupAlive(pid) && Date.now() - start < graceMs) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (groupAlive(pid)) {
    killGroup(pid, "SIGKILL");
    const killStart = Date.now();
    while (groupAlive(pid) && Date.now() - killStart < 1000) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

function killProcessTreeSync(pid: number): void {
  killGroup(pid, "SIGKILL");
}

/** Kill whatever is LISTENING on `port` — nothing else. A bare `lsof -ti:PORT`
 *  also matched every process with a mere connection numbered `port` (either
 *  side of the tuple: a browser's ephemeral port, a peer's remote port) and
 *  SIGKILLed it. */
export function killPortOccupants(port: number): void {
  try {
    execSync(
      `lsof -ti TCP:${port} -sTCP:LISTEN | xargs kill -9 2>/dev/null; true`,
      {
        shell: "zsh",
      },
    );
  } catch {}
}

const activeServerPids = new Set<number>();
/** Ports we deliberately reclaimed — only these are force-freed at teardown,
 *  so a foreign server that bound our port meanwhile is never killed. */
const reclaimedPorts = new Set<number>();
const logFds = new Map<number, number>();
let globalCleanupInstalled = false;

function installGlobalCleanup(): void {
  if (globalCleanupInstalled) return;
  globalCleanupInstalled = true;
  const killAllSync = () => {
    for (const pid of activeServerPids) killProcessTreeSync(pid);
  };
  process.on("exit", killAllSync);
  process.on("SIGINT", () => {
    killAllSync();
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    killAllSync();
    process.exit(143);
  });
}

/** Spawn a detached example/Vite server and register its process group. */
export function spawnDevServer({
  port,
  experimentName,
  cwd = process.cwd(),
  logFile,
  strictPort = false,
  development = false,
  reclaimPort = true,
}: DevServerOptions): ChildProcess {
  if (reclaimPort) {
    killPortOccupants(port);
    reclaimedPorts.add(port);
  } else if (portInUse(port)) {
    throw new Error(
      `Port ${port} is already in use by another process — refusing to kill it. ` +
        `Pass a different port, or free it yourself.`,
    );
  }
  const logFd = logFile ? openSync(logFile, "a") : undefined;
  const server = experimentName
    ? spawn(
        "npm",
        ["start", "--", `--name=${experimentName}`, `--port=${port}`],
        {
          stdio: ["ignore", logFd ?? "ignore", logFd ?? "ignore"],
          detached: true,
          cwd,
          env: { ...process.env, VITE_NO_OPEN: "1" },
        },
      )
    : spawn(
        "npx",
        [
          "vite",
          ...(development ? ["--mode", "development"] : []),
          "--port",
          String(port),
          ...(strictPort ? ["--strictPort"] : []),
        ],
        {
          stdio: ["ignore", logFd ?? "ignore", logFd ?? "pipe"],
          detached: true,
          cwd,
          env: { ...process.env, VITE_NO_OPEN: "1" },
        },
      );
  installGlobalCleanup();
  if (server.pid) {
    activeServerPids.add(server.pid);
    if (logFd !== undefined) logFds.set(server.pid, logFd);
  } else if (logFd !== undefined) {
    closeSync(logFd);
  }
  return server;
}

/** Stop a server group and guarantee its port is released. */
export async function stopDevServer(
  server: ChildProcess | undefined,
  port: number,
): Promise<void> {
  if (server?.pid) {
    await killProcessTree(server.pid);
    activeServerPids.delete(server.pid);
    const logFd = logFds.get(server.pid);
    if (logFd !== undefined) closeSync(logFd);
    logFds.delete(server.pid);
  }
  if (reclaimedPorts.has(port)) {
    killPortOccupants(port);
    reclaimedPorts.delete(port);
  }
}
