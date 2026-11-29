import { useFetchQuery } from "@/data/query";
import { usePluginList } from "@/plugins/plugin-list";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  MAGPIE_USAGE_PLUGIN_ID,
  usageHistoryRpc,
} from "../../../../plugins/magpie-usage-source/shared/history";

export const magpieHistoryQueryKey = (serverId: string) =>
  ["usage", serverId, "magpie-history"] as const;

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
    queryFn: async () => {
      if (!client) throw new Error("Magpie usage host is disconnected");
      try {
        return usageHistoryRpc.output.parse(
          await client.invokePluginRpc(MAGPIE_USAGE_PLUGIN_ID, usageHistoryRpc.name, {}),
        );
      } catch (error) {
        // Older installations can still serve their original usage cards.
        if (
          error instanceof Error &&
          error.message.includes(`Unknown RPC method: ${usageHistoryRpc.name}`)
        )
          return null;
        throw error;
      }
    },
  });
  return { supported, discovering: plugins.isFetching && !plugins.data, query };
}
