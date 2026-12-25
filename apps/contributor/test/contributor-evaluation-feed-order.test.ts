// spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run"
import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, expect, test } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outbound } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { CallerLive } from "@repo/backend/caller";
import { accountSettings } from "@repo/backend/points";
import { traceCollectionRoutes } from "../src/traces/collection.vibe";

const origin = "http://localhost:8789";
const at = "2026-12-26T01:00:00.000Z";
const memory = openMemoryD1(readMigrations());
const db = memory.database;

const services = Layer.provideMerge(
  Layer.mergeAll(CallerLive, accountSettings({ SLOP_ENVIRONMENT: "local", PAYMENTS_ALLOWED_ORIGIN: origin, TRACE_AUTH_SECRET: "evaluation-feed-order-journey-secret-00001", SLOP_IDENTITY: { fetch: () => Promise.reject(new Error("the evaluation feed signs nobody in")) } })),
  Layer.mergeAll(d1(db), webCrypto, outbound, rolesFrom({ ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "" })),
);
const routes = traceCollectionRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

afterAll(async () => {
  await web.dispose();
  memory.close();
});

const feed = async (cursor?: string) => {
  const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`;
  const response = await web.handler(new Request(`${origin}/api/v1/evaluation-pull-requests${query}`), execution);
  const body = (await response.json()) as { readonly evaluations?: ReadonlyArray<{ readonly pullRequestNodeId: string }>; readonly nextCursor?: string | null };
  return { status: response.status, nodes: (body.evaluations ?? []).map((row) => row.pullRequestNodeId), nextCursor: body.nextCursor ?? null };
};

test(`The public evaluation feed lists every author-opened pull request on a marked run in recording order at the same instant (spec/contributor/evaluationRun.md, "The public evaluation feed lists every author-opened pull request on a marked run")`, async () => {
  const manifest = JSON.stringify({ id: "eval-order", status: "active", slopbot: { evaluationRuns: true } });
  const digest = "a".repeat(64);
  const statement = (query: string, ...params: ReadonlyArray<string | number>) => db.prepare(query).bind(...params);
  await db.batch([
    statement("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES ('eval-order', 'active', 1, ?, ?, ?, ?)", manifest, digest, at, at),
    statement("INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES ('run-order', 'client-run-order', '7501', 'eval-author', 'eval-order', 'eval-order/widget', 'rev-1', 'anthropic', 'claude-opus-4-1', 'claude-code', '2.0.0', 'awaiting_trace', NULL, ?, NULL, 'create-run-order', NULL)", at),
    statement("INSERT INTO evaluation_runs (run_id, github_user_id, project_id, project_revision, created_at) VALUES ('run-order', '7501', 'eval-order', 1, ?)", at),
    statement("INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES ('zzzzzzzz-0000-4000-8000-000000000001', 'run-order', '7501', 'pull_request_opened', ?, 'agent', 'PR_first', NULL, NULL, ?, 'event-key-first')", at, at),
    statement("INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES ('aaaaaaaa-0000-4000-8000-000000000002', 'run-order', '7501', 'pull_request_opened', ?, 'agent', 'PR_second', NULL, NULL, ?, 'event-key-second')", at, at),
    statement("INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES ('mmmmmmmm-0000-4000-8000-000000000003', 'run-order', '7501', 'pull_request_opened', ?, 'agent', 'PR_third', NULL, NULL, ?, 'event-key-third')", at, at),
  ]);

  expect(await feed()).toEqual({ status: 200, nodes: ["PR_first", "PR_second", "PR_third"], nextCursor: null });
  expect(await feed(`${at}|zzzzzzzz-0000-4000-8000-000000000001`)).toEqual({ status: 200, nodes: ["PR_second", "PR_third"], nextCursor: null });
  const first = (await db.prepare("SELECT rowid AS seq FROM run_progress_events WHERE github_object_id = 'PR_first'").all()).results[0] as { readonly seq: number };
  expect(await feed(`${at}|${first.seq}`)).toEqual({ status: 200, nodes: ["PR_second", "PR_third"], nextCursor: null });
});
