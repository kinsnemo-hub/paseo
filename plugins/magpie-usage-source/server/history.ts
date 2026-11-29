import { stat } from "node:fs/promises";
import type {
  TokenCounts,
  UsageHistory,
  UsageHistoryAvailable,
  UsageHistoryPeriod,
} from "../shared/history";
import { readUsageRecords, type UsageRecord } from "./records";

const emptyCounts = (): TokenCounts => ({ input: 0, output: 0, cacheRead: 0 });
const total = (counts: TokenCounts) => counts.input + counts.output;
const pad = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

type Model = UsageHistoryPeriod["harnesses"][number]["models"][number];
type Harness = Omit<UsageHistoryPeriod["harnesses"][number], "models"> & {
  models: Map<string, Model>;
};

function makeAccumulator(labels: string[]) {
  return {
    buckets: new Map(labels.map((label) => [label, new Map<string, number>()])),
    harnesses: new Map<string, Harness>(),
  };
}

function addRecord(
  period: ReturnType<typeof makeAccumulator>,
  label: string,
  row: UsageRecord,
  harnessLabel: string,
) {
  const bucket = period.buckets.get(label);
  if (!bucket) return;
  let harness = period.harnesses.get(row.harness);
  if (!harness) {
    harness = { ...emptyCounts(), id: row.harness, label: harnessLabel, models: new Map() };
    period.harnesses.set(row.harness, harness);
  }
  const modelKey = JSON.stringify([row.provider, row.model]);
  let model = harness.models.get(modelKey);
  if (!model) {
    model = { ...emptyCounts(), model: row.model, provider: row.provider };
    harness.models.set(modelKey, model);
  }
  const input = row.input + row.read + row.write;
  for (const counts of [model, harness]) {
    counts.input += input;
    counts.output += row.output;
    counts.cacheRead += row.read;
  }
  bucket.set(row.harness, (bucket.get(row.harness) ?? 0) + input + row.output);
}

function toPeriod({ buckets, harnesses }: ReturnType<typeof makeAccumulator>): UsageHistoryPeriod {
  return {
    buckets: [...buckets].map(([label, tokens]) => ({ label, tokens: Object.fromEntries(tokens) })),
    harnesses: [...harnesses.values()]
      .sort((a, b) => total(b) - total(a) || a.id.localeCompare(b.id))
      .map(({ id, label, input, output, cacheRead, models }) => ({
        id,
        label,
        input,
        output,
        cacheRead,
        models: [...models.values()].sort(
          (a, b) => total(b) - total(a) || a.model.localeCompare(b.model),
        ),
      })),
  };
}

export async function readUsageHistory(
  path: string,
  now: Date,
  labelFor: (harness: string) => string,
  sessionStarts?: ReadonlyMap<string, number>,
): Promise<UsageHistoryAvailable> {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const date = dayKey(now);
  const weekStart = new Date(year, month, day - 6);
  const start = Math.min(weekStart.getTime(), new Date(year, month, 1).getTime());
  const ranges = {
    today: makeAccumulator(
      Array.from({ length: 1 + Math.floor(now.getHours() / 3) }, (_, i) => `${pad(i * 3)}:00`),
    ),
    week: makeAccumulator(
      Array.from({ length: 7 }, (_, i) => dayKey(new Date(year, month, day - 6 + i))),
    ),
    month: makeAccumulator(
      Array.from({ length: day }, (_, i) => dayKey(new Date(year, month, i + 1))),
    ),
  };
  for await (const row of readUsageRecords(path, start, now.getTime())) {
    if (sessionStarts) {
      const sessionStart = row.nativeSession ? sessionStarts.get(row.nativeSession) : undefined;
      if (sessionStart === undefined || row.time < sessionStart) continue;
    }
    const at = new Date(row.time);
    const localDay = dayKey(at);
    const harnessLabel = labelFor(row.harness);
    if (localDay === date) {
      addRecord(ranges.today, `${pad(Math.floor(at.getHours() / 3) * 3)}:00`, row, harnessLabel);
    }
    addRecord(ranges.week, localDay, row, harnessLabel);
    addRecord(ranges.month, localDay, row, harnessLabel);
  }
  return {
    status: "available",
    date,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    periods: {
      today: toPeriod(ranges.today),
      week: toPeriod(ranges.week),
      month: toPeriod(ranges.month),
    },
  };
}

export function createUsageHistoryReader(path: string, labelFor: (harness: string) => string) {
  let snapshot: { key: string; data: Promise<UsageHistory> } | undefined;
  return async (sessionStarts?: ReadonlyMap<string, number>): Promise<UsageHistory> => {
    const now = new Date();
    const file = await stat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!file) return { status: "missing" };
    const sessionsKey = sessionStarts ? JSON.stringify([...sessionStarts].sort()) : "all";
    const key = `${file.ino}:${file.size}:${file.mtimeMs}:${Math.floor(now.getTime() / 60_000)}:${sessionsKey}`;
    if (snapshot?.key === key) return snapshot.data;
    const data = readUsageHistory(path, now, labelFor, sessionStarts).catch(
      (error: unknown): UsageHistory => {
        if (snapshot?.data === data) snapshot = undefined;
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "missing" };
        throw error;
      },
    );
    snapshot = { key, data };
    return data;
  };
}
