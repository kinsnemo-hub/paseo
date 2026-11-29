import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext, UsageReport } from "@getpaseo/plugin/server";
import { z } from "zod";
import { createUsageHistoryReader } from "./server/history";
import { readUsageRecords } from "./server/records";
import { paseoUsageHistoryRpc, usageHistoryRpc } from "./shared/history";

const inputSchema = z.object({ harness: z.string().min(1) });
const logPath = join(
  process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
  "magpie",
  "usage.jsonl",
);
const periodMs = 7 * 24 * 60 * 60 * 1000;
const harnessLabels: Readonly<Record<string, string>> = {
  dsh: "DeepSeek Harness",
  codex: "Codex",
  claude: "Claude Code",
  opencode: "OpenCode",
  gemini: "Gemini CLI",
  pi: "Pi",
  copilot: "GitHub Copilot",
};
const labelForHarness = (id: string) => (Object.hasOwn(harnessLabels, id) ? harnessLabels[id] : id);
const readHistory = createUsageHistoryReader(logPath, labelForHarness);
const readPaseoHistory = createUsageHistoryReader(logPath, labelForHarness);

interface Counts {
  input: number;
  output: number;
  read: number;
  write: number;
  calls: number;
}

function counts(): Counts {
  return { input: 0, output: 0, read: 0, write: 0, calls: 0 };
}

async function readUsageLog(now: number): Promise<Map<string, Map<string, Counts>>> {
  const byHarness = new Map<string, Map<string, Counts>>();
  for await (const row of readUsageRecords(logPath, now - periodMs, now)) {
    const { harness, model: modelId, provider, input, output, read, write } = row;
    const model = provider ? `${provider}/${modelId}` : modelId;
    let models = byHarness.get(harness);
    if (!models) {
      models = new Map();
      byHarness.set(harness, models);
    }
    let total = models.get(model);
    if (!total) {
      total = counts();
      models.set(model, total);
    }
    total.input += input;
    total.output += output;
    total.read += read;
    total.write += write;
    total.calls++;
  }
  return byHarness;
}

let snapshot: { key: string; data: ReturnType<typeof readUsageLog> } | undefined;

async function usageSnapshot() {
  if (process.platform !== "win32") return new Map<string, Map<string, Counts>>();
  let identity;
  try {
    identity = await stat(logPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return new Map<string, Map<string, Counts>>();
    throw error;
  }
  const now = Date.now();
  const key = `${identity.ino}:${identity.size}:${identity.mtimeMs}:${Math.floor(now / 60_000)}`;
  if (snapshot?.key === key) return snapshot.data;
  const data = readUsageLog(now);
  const attempt = { key, data };
  snapshot = attempt;
  try {
    return await data;
  } catch (error) {
    if (snapshot === attempt) snapshot = undefined;
    throw error;
  }
}

const integer = new Intl.NumberFormat("zh-CN");
const percentage = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });

function formatHit(total: Counts): string {
  // Magpie stores uncached input, cache reads, and cache writes in separate fields.
  const input = total.input + total.read + total.write;
  return input ? percentage.format(total.read / input) : "—";
}

async function fetchUsage(input: unknown): Promise<UsageReport> {
  const { harness } = inputSchema.parse(input);
  const models = (await usageSnapshot()).get(harness) ?? new Map<string, Counts>();
  const total = counts();
  for (const model of models.values()) {
    total.input += model.input;
    total.output += model.output;
    total.read += model.read;
    total.write += model.write;
    total.calls += model.calls;
  }
  const byVolume = [...models].sort(
    ([, a], [, b]) =>
      b.input + b.output + b.read + b.write - (a.input + a.output + a.read + a.write),
  );
  const details = [
    { id: "calls", label: "近 7 天 · 有用量的请求", value: integer.format(total.calls) },
    {
      id: "input",
      label: "输入 token（含缓存）",
      value: integer.format(total.input + total.read + total.write),
    },
    { id: "output", label: "输出 token", value: integer.format(total.output) },
    {
      id: "cache",
      label: "缓存读取 token · 命中率",
      value: `${integer.format(total.read)} · ${formatHit(total)}`,
    },
    ...byVolume.flatMap(([model, row], index) => [
      { id: `model-${index}`, label: model, value: `${integer.format(row.calls)} 次` },
      {
        id: `tokens-${index}`,
        label: "输入 / 输出 token",
        value: `${integer.format(row.input + row.read + row.write)} / ${integer.format(row.output)}`,
      },
      {
        id: `cache-${index}`,
        label: "缓存读取 token · 命中率",
        value: `${integer.format(row.read)} · ${formatHit(row)}`,
      },
    ]),
  ];
  return {
    status: "available",
    planLabel: labelForHarness(harness),
    windows: [],
    details,
  };
}

export default function contribute(server: PluginServerContext) {
  server.handle(usageHistoryRpc, async (_input, { paseo }) => {
    const { config } = await paseo.config.get();
    if (config.usage?.enabled === false) return { status: "off" };
    return readHistory();
  });
  server.handle(paseoUsageHistoryRpc, async ({ sessions }, { paseo }) => {
    const { config } = await paseo.config.get();
    if (config.usage?.enabled === false) return { status: "off" };
    const sessionStarts = new Map<string, number>();
    for (const { id, start } of sessions) {
      sessionStarts.set(id, Math.min(sessionStarts.get(id) ?? start, start));
    }
    return readPaseoHistory(sessionStarts);
  });
  server.registerUsageSource({
    id: "magpie",
    label: "Magpie",
    input: inputSchema,
    async discover(scope) {
      if (scope.kind !== "global") return [];
      return [...(await usageSnapshot()).keys()].map((harness) => ({
        key: createHash("sha256").update(harness).digest("hex").slice(0, 20),
        label: labelForHarness(harness),
        harness: labelForHarness(harness),
        input: { harness },
      }));
    },
    fetch: fetchUsage,
  });
  return () => {};
}
