import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { z } from "zod";

const rowSchema = z.object({
  t: z.string(),
  agent: z.string().trim().min(1),
  model: z.string().trim().min(1),
  provider: z.string().trim().optional(),
  source: z.string().optional(),
  native_session: z.string().nullish(),
  in: z.unknown(),
  out: z.unknown(),
  cache_read: z.unknown(),
  cache_write: z.unknown(),
});

function tokenCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export interface UsageRecord {
  time: number;
  harness: string;
  model: string;
  provider: string;
  nativeSession: string | null;
  input: number;
  output: number;
  read: number;
  write: number;
}

export async function* readUsageRecords(
  logPath: string,
  start: number,
  now: number,
): AsyncGenerator<UsageRecord> {
  const stream = createReadStream(logPath, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        continue; // The gateway may still be appending the final record.
      }
      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) continue;
      const row = parsed.data;
      const time = Date.parse(row.t);
      const harness = row.agent.toLowerCase();
      if (!Number.isFinite(time) || time < start || time > now) continue;
      if (row.source === "probe" || harness === "magpie") continue;
      const input = tokenCount(row.in);
      const output = tokenCount(row.out);
      const read = tokenCount(row.cache_read);
      const write = tokenCount(row.cache_write);
      if (input + output + read + write === 0) continue;
      yield {
        time,
        harness,
        model: row.model,
        provider: row.provider ?? "",
        nativeSession: row.native_session || null,
        input,
        output,
        read,
        write,
      };
    }
  } finally {
    lines.close();
    stream.destroy();
  }
}
