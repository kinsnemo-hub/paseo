import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const MAGPIE_USAGE_PLUGIN_ID = "magpie-usage-source";
export const usagePeriods = ["today", "week", "month"] as const;
export type UsagePeriod = (typeof usagePeriods)[number];

const tokenCounts = z.object({
  input: z.number().int().nonnegative(),
  output: z.number().int().nonnegative(),
  cacheRead: z.number().int().nonnegative(),
});
const period = z.object({
  buckets: z
    .array(
      z.object({
        label: z.string(),
        tokens: z.record(z.string(), z.number().int().nonnegative()),
      }),
    )
    .max(31),
  harnesses: z.array(
    tokenCounts.extend({
      id: z.string(),
      label: z.string(),
      models: z.array(tokenCounts.extend({ model: z.string(), provider: z.string() })),
    }),
  ),
});

const historyOutput = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("available"),
    date: z.string(),
    timeZone: z.string(),
    periods: z.object({ today: period, week: period, month: period }),
  }),
  z.object({ status: z.literal("missing") }),
  z.object({ status: z.literal("off") }),
]);

export const usageHistoryRpc = defineRpc({
  name: "usage.history",
  input: z.object({}),
  output: historyOutput,
});

export const paseoUsageHistoryRpc = defineRpc({
  name: "usage.paseo_history",
  input: z.object({
    sessions: z.array(z.object({ id: z.string().min(1), start: z.number().int() })),
  }),
  output: historyOutput,
});

export type UsageHistory = z.infer<typeof historyOutput>;
export type UsageHistoryAvailable = Extract<UsageHistory, { status: "available" }>;
export type UsageHistoryPeriod = z.infer<typeof period>;
export type TokenCounts = z.infer<typeof tokenCounts>;
