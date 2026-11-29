import { useFetchQuery } from "@/data/query";
import { usePluginList } from "@/plugins/plugin-list";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  MAGPIE_USAGE_PLUGIN_ID,
  paseoUsageHistoryRpc,
  usageHistoryRpc,
} from "../../../../plugins/magpie-usage-source/shared/history";
import { listPaseoUsageAgents, scopeUsageToPaseo } from "./paseo-usage-scope";

export const magpieHistoryQueryKey = (serverId: string) =>
  ["usage", serverId, scopeUsageToPaseo ? "paseo-magpie-history" : "magpie-history"] as const;

export function useMagpieHistory(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const plugins = usePluginList(serverId);
  const supported =
    !plugins.isPlaceholderData &&
    plugins.data?.some(
      (plugin) => plugin.id === MAGPIE_USAGE_PLUGIN_ID && plugin.status === "running",
    );
  const query = useFetchQuery({
    queryKey: magpieHistoryQueryKey(serverId),
    enabled: Boolean(client && supported),
    dataShape: "value",
    staleTimeMs: 60_000,
    queryFn: async ({ signal }) => {
      if (!client) throw new Error("Magpie usage host is disconnected");
      const rpc = scopeUsageToPaseo ? paseoUsageHistoryRpc : usageHistoryRpc;
      try {
        const sessions = scopeUsageToPaseo
          ? (await listPaseoUsageAgents(client, signal)).flatMap((agent) => {
              const id = agent.persistence?.sessionId;
              const start = Date.parse(agent.createdAt);
              return id && Number.isFinite(start) ? [{ id, start }] : [];
            })
          : undefined;
        return rpc.output.parse(
          await client.invokePluginRpc(
            MAGPIE_USAGE_PLUGIN_ID,
            rpc.name,
            sessions ? { sessions } : {},
          ),
        );
      } catch (error) {
        if (error instanceof Error && error.message.includes(`Unknown RPC method: ${rpc.name}`))
          return null;
        throw error;
      }
    },
  });
  return { supported, discovering: plugins.isFetching && !plugins.data, query };
}
