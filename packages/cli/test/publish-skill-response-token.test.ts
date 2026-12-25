import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

function makeCommittedSkillRepo(): string {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-publish-response-token-"));
  execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
  execFileSync("git", ["config", "core.autocrlf", "false"], { cwd: scratch });
  fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
  fs.writeFileSync(
    path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
    '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
  );
  execFileSync("git", ["add", "-A"], { cwd: scratch });
  execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
  return scratch;
}

describe("publish-skill registry response token redaction", () => {
  test("does not print the registry token when the registry echoes it back", async () => {
    const scratch = makeCommittedSkillRepo();
    const prevToken = process.env.SLOP_TEST_PUBLISH_RESPONSE_TOKEN;
    const secret = "echoed-registry-secret";
    let mode: "json" | "text" = "json";
    const server = createServer((req, res) => {
      if (mode === "json") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: "bad auth",
            authorization: req.headers.authorization,
            nested: [{ [secret]: secret }],
          }),
        );
        return;
      }
      res.writeHead(500, { "content-type": "text/plain" });
      res.end(`rejected Bearer ${secret}`);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      process.env.SLOP_TEST_PUBLISH_RESPONSE_TOKEN = secret;
      for (mode of ["json", "text"] as const) {
        const rec = createRecorder();
        expect(
          await runCli({
            argv: [
              "publish-skill",
              "publish",
              "--skill",
              "slop-contributor",
              "--registry",
              `http://127.0.0.1:${String(address.port)}/v1/skills`,
              "--token-env",
              "SLOP_TEST_PUBLISH_RESPONSE_TOKEN",
              "--json",
            ],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: rec.io,
          }),
        ).toBe(1);
        expect(rec.out()).toContain("HTTP 500");
        expect(rec.out()).toContain("[redacted]");
        expect(rec.out()).not.toContain(secret);
        expect(rec.err()).not.toContain(secret);
      }
    } finally {
      if (prevToken === undefined) delete process.env.SLOP_TEST_PUBLISH_RESPONSE_TOKEN;
      else process.env.SLOP_TEST_PUBLISH_RESPONSE_TOKEN = prevToken;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
