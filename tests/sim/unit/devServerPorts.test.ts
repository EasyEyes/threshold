/**
 * @jest-environment node
 */
import { describe, expect, test } from "@jest/globals";
import { createServer, createConnection, type Server, type Socket } from "net";
import { execSync, spawn, type ChildProcess } from "child_process";
import { once } from "events";
import {
  findFreePort,
  killPortOccupants,
  portInUse,
} from "../../../server/devServer";

const listen = (srv: Server, port: number): Promise<void> =>
  new Promise((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(port, "127.0.0.1", () => resolve());
  });
const close = (srv: Server, sock?: Socket): Promise<void> =>
  new Promise((resolve) => {
    sock?.destroy();
    srv.close(() => resolve());
  });

describe("devServer port helpers", () => {
  test("findFreePort returns a port nothing is listening on", async () => {
    const port = await findFreePort();
    expect(port).toBeGreaterThan(1024);
    expect(portInUse(port)).toBe(false);
  });

  test("portInUse is true for a listening port", async () => {
    const srv = createServer();
    await listen(srv, 0);
    const { port } = srv.address() as { port: number };
    try {
      expect(portInUse(port)).toBe(true);
    } finally {
      await close(srv);
    }
  });

  test("ADVERSARIAL: an unrelated client connection using the port number is not a conflict", async () => {
    // Auto-picked ports come from the same ephemeral range browsers and Node
    // use for OUTGOING connections. `lsof -ti:PORT` matched those too, so a
    // free port was reported "already in use" and the run failed before it
    // started (seen in 1 of 5 consecutive sims).
    const srv = createServer();
    await listen(srv, 0);
    const { port: serverPort } = srv.address() as { port: number };
    const wanted = await findFreePort();
    const client = createConnection({ port: serverPort, localPort: wanted });
    await new Promise((resolve, reject) => {
      client.once("connect", resolve);
      client.once("error", reject);
    });
    try {
      expect(client.localPort).toBe(wanted);
      expect(portInUse(wanted)).toBe(false);
    } finally {
      await close(srv, client);
    }
  });

  test("ADVERSARIAL: reclaiming a port kills its listener, never a process that merely has a connection on that number", async () => {
    // Both endpoints live in CHILD processes: with a bare `lsof -ti:PORT`, the
    // match included the peer's REMOTE port, so this test's own process would
    // have been SIGKILLed while proving the point.
    const nodeChild = (code: string): ChildProcess =>
      spawn(process.execPath, ["-e", code], { stdio: "ignore" });
    const waitFor = async (cond: () => boolean, ms = 8000) => {
      const until = Date.now() + ms;
      while (!cond()) {
        if (Date.now() > until) throw new Error("condition not met in time");
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    const kids: ChildProcess[] = [];
    try {
      const listenerPort = await findFreePort();
      const listener = nodeChild(
        `require("net").createServer(() => {}).listen(${listenerPort}, "127.0.0.1", () => setInterval(() => {}, 1000));`,
      );
      kids.push(listener);
      await waitFor(() => portInUse(listenerPort));

      const echoPort = await findFreePort();
      kids.push(
        nodeChild(
          `require("net").createServer((s) => s.pipe(s)).listen(${echoPort}, "127.0.0.1", () => setInterval(() => {}, 1000));`,
        ),
      );
      await waitFor(() => portInUse(echoPort));
      const bystanderPort = await findFreePort();
      const bystander = nodeChild(
        `const s = require("net").connect({ port: ${echoPort}, localPort: ${bystanderPort} }, () => setInterval(() => s.write("x"), 100));`,
      );
      kids.push(bystander);
      await waitFor(() => {
        try {
          return (
            execSync(
              `lsof -a -p ${bystander.pid} -iTCP:${bystanderPort} -sTCP:ESTABLISHED -t`,
              { stdio: ["ignore", "pipe", "ignore"] },
            ).length > 0
          );
        } catch {
          return false;
        }
      });

      killPortOccupants(bystanderPort);
      await new Promise((r) => setTimeout(r, 500));
      // The bystander only OWNS a connection numbered `bystanderPort`; it must survive.
      expect(bystander.exitCode).toBeNull();
      expect(bystander.signalCode).toBeNull();

      killPortOccupants(listenerPort);
      const [, signal] = await once(listener, "exit");
      expect(signal).toBe("SIGKILL");
    } finally {
      for (const kid of kids)
        if (kid.exitCode === null && kid.signalCode === null)
          kid.kill("SIGKILL");
    }
  }, 30_000);
});
