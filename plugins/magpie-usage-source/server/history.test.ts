import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { paseoUsageHistoryRpc, usageHistoryRpc } from "../shared/history";
import { createUsageHistoryReader, readUsageHistory } from "./history";

it("builds host-local periods across a month boundary without double-counting cached input", async (test) => {
  const directory = await mkdtemp(join(tmpdir(), "magpie-history-"));
  test.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "usage.jsonl");
  const read = createUsageHistoryReader(path, (id) => id);
  assert.deepEqual(await read(), { status: "missing" });

  const record = (at: Date, overrides: object = {}) =>
    JSON.stringify({
      t: at.toISOString(),
      agent: "codex",
      model: "example",
      provider: "route-a",
      in: 10,
      out: 5,
      cache_read: 20,
      cache_write: 5,
      ...overrides,
    });
  const now = new Date(2026, 11, 2, 9, 30);
  await writeFile(
    path,
    [
      record(new Date(2026, 10, 25, 23, 59)), // Before the seven calendar days.
      record(new Date(2026, 10, 26, 0, 0)),
      record(new Date(2026, 11, 1, 2, 0), { agent: "dsh" }),
      record(new Date(2026, 11, 2, 8, 59)),
      record(new Date(2026, 11, 2, 9, 0), { provider: "route-b", cache_read: 0 }),
      record(new Date(2026, 11, 2, 9, 10), { source: "probe" }),
      record(new Date(2026, 11, 2, 9, 15), { agent: "magpie" }),
      record(new Date(2026, 11, 2, 10, 0)), // Future row.
      "unfinished json",
    ].join("\n"),
  );

  const history = usageHistoryRpc.output.parse(await readUsageHistory(path, now, (id) => id));
  assert.equal(history.status, "available");
  const { today, week, month } = history.periods;
  assert.deepEqual(
    today.buckets.map((bucket) => bucket.label),
    ["00:00", "03:00", "06:00", "09:00"],
  );
  assert.equal(week.buckets[0].label, "2026-11-26");
  assert.equal(week.buckets.length, 7);
  assert.equal(month.buckets[0].label, "2026-12-01");
  assert.equal(month.buckets.length, 2);
  assert.deepEqual(today.harnesses, [
    {
      id: "codex",
      label: "codex",
      input: 50,
      output: 10,
      cacheRead: 20,
      models: [
        { model: "example", provider: "route-a", input: 35, output: 5, cacheRead: 20 },
        { model: "example", provider: "route-b", input: 15, output: 5, cacheRead: 0 },
      ],
    },
  ]);
  assert.equal(week.harnesses[0].input - month.harnesses[0].input, 35);
  for (const period of Object.values(history.periods)) {
    const chartTotal = period.buckets.reduce(
      (sum, bucket) => sum + Object.values(bucket.tokens).reduce((a, b) => a + b, 0),
      0,
    );
    assert.equal(
      chartTotal,
      period.harnesses.reduce((sum, harness) => sum + harness.input + harness.output, 0),
    );
  }
});

it("counts Magpie records only after a matching Paseo session was created", async (test) => {
  const directory = await mkdtemp(join(tmpdir(), "magpie-paseo-history-"));
  test.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "usage.jsonl");
  const now = new Date(2026, 10, 28, 15);
  const start = now.getTime() - 60_000;
  const rows = [
    { native_session: "paseo", in: 10 },
    { native_session: "other", in: 50 },
    { native_session: null, in: 80 },
    { session: "paseo", in: 60 },
    { native_session: "paseo", in: 500, t: new Date(start - 1).toISOString() },
  ];
  await writeFile(
    path,
    rows
      .map((row) =>
        JSON.stringify({
          t: now.toISOString(),
          agent: "codex",
          model: "example",
          out: 0,
          cache_read: 0,
          cache_write: 0,
          ...row,
        }),
      )
      .join("\n"),
  );

  const read = (sessions: ReadonlyMap<string, number>) =>
    readUsageHistory(path, now, (id) => id, sessions);
  const history = paseoUsageHistoryRpc.output.parse(await read(new Map([["paseo", start]])));
  assert.equal(history.status, "available");
  for (const period of Object.values(history.periods)) {
    assert.deepEqual(
      period.harnesses.map(({ input }) => input),
      [10],
    );
    assert.equal(
      period.buckets.reduce((sum, bucket) => sum + (bucket.tokens.codex ?? 0), 0),
      10,
    );
  }
  assert.deepEqual((await read(new Map())).periods.today.harnesses, []);
});
