import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { runDeviceWith, type DeviceFlags, type DeviceOps } from "../src/commands/device.ts";
import type { CliContext } from "../src/runner.ts";

function makeWorkspace(): { readonly rootDir: string; readonly appRealPath: string; readonly cleanup: () => void } {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-reuse-"));
  const appDir = path.join(rootDir, "apps", "app");
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(appDir, "package.json"), JSON.stringify({ name: "@repo/app" }));
  return {
    rootDir,
    appRealPath: fs.realpathSync(appDir),
    cleanup: () => fs.rmSync(rootDir, { recursive: true, force: true }),
  };
}

const baseFlags: DeviceFlags = {
  app: undefined,
  host: undefined,
  port: "5173",
  https: false,
  ios: false,
  android: false,
  target: undefined,
  "dry-run": false,
};

describe("device reuse matches the requested bind scope", () => {
  test("a wildcard request does not reuse a loopback-only server or claim its network URLs", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      let started = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: (url) => Promise.resolve(url.includes("127.0.0.1") ? ws.appRealPath : undefined),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started = true;
          return Promise.resolve({ ok: true, port });
        },
      };
      const result = await runDeviceWith({ flags: { ...baseFlags, host: "0.0.0.0" } }, ctx, ops);
      expect(result.ok).toBe(true);
      expect(started).toBe(true);
      if (result.ok) expect(result.data).toMatchObject({ reused: false });
    } finally {
      ws.cleanup();
    }
  });

  test("an explicit loopback request does not reuse a server that answers on the network", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      let started = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => Promise.resolve(ws.appRealPath),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started = true;
          return Promise.resolve({ ok: true, port });
        },
      };
      const result = await runDeviceWith({ flags: { ...baseFlags, host: "127.0.0.1" } }, ctx, ops);
      expect(result.ok).toBe(true);
      expect(started).toBe(true);
      if (result.ok) expect(result.data).toMatchObject({ reused: false, networkUrls: [] });
    } finally {
      ws.cleanup();
    }
  });

  test("a wildcard request still reuses a server that answers on the network", async () => {
    const ws = makeWorkspace();
    try {
      const ctx: CliContext = { rootDir: ws.rootDir, cwd: ws.rootDir, json: true, io: { writeOut: () => undefined, writeErr: () => undefined } };
      let started = false;
      const ops: DeviceOps = {
        platform: "linux",
        lanAddresses: () => ["192.168.1.42"],
        probeAppDir: () => Promise.resolve(ws.appRealPath),
        listAndroidDevices: () => [],
        adbReverse: () => ({ ok: true }),
        openAndroidUrl: () => ({ ok: true }),
        openIosUrl: () => ({ ok: true }),
        startServer: ({ port }) => {
          started = true;
          return Promise.resolve({ ok: true, port });
        },
      };
      const result = await runDeviceWith({ flags: { ...baseFlags, host: "0.0.0.0" } }, ctx, ops);
      expect(result.ok).toBe(true);
      expect(started).toBe(false);
      if (result.ok) {
        expect(result.data).toMatchObject({ reused: true, networkUrls: ["http://192.168.1.42:5173/"] });
      }
    } finally {
      ws.cleanup();
    }
  });
});
