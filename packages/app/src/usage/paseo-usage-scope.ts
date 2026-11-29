import type { DaemonClient, FetchAgentHistoryEntry } from "@getpaseo/client/internal/daemon-client";
import { Platform } from "react-native";

export const scopeUsageToPaseo = Platform.OS === "android";

export async function listPaseoUsageAgents(
  client: Pick<DaemonClient, "fetchAgentHistory">,
  signal?: AbortSignal,
) {
  const agents = new Map<string, FetchAgentHistoryEntry["agent"]>();
  let cursor: string | null = null;
  do {
    if (signal?.aborted) throw new Error("Usage request canceled");
    const { entries, pageInfo } = await client.fetchAgentHistory({
      filter: { includeArchived: true, includeBackground: true },
      page: { limit: 200, cursor: cursor ?? undefined },
    });
    for (const { agent } of entries) agents.set(agent.id, agent);
    cursor = pageInfo.nextCursor;
  } while (cursor);
  if (signal?.aborted) throw new Error("Usage request canceled");
  return [...agents.values()];
}
