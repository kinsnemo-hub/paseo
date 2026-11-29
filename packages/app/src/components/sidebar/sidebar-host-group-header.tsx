import { ChevronDown, ChevronRight, Server } from "lucide-react-native";
import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { DEFAULT_RELAY_ENDPOINT } from "@getpaseo/protocol/daemon-endpoints";
import { HostStatusDot } from "@/components/host-status-dot";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useHostRuntimeSnapshot, type HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { density } from "@/styles/density";
import type { SidebarHostGroup } from "./sidebar-projection";

function formatRelay(endpoint: string, t: TFunction): string {
  const official = endpoint.trim().toLowerCase() === DEFAULT_RELAY_ENDPOINT;
  return t(official ? "sidebar.hostGroup.officialRelay" : "sidebar.hostGroup.customRelay", {
    endpoint,
  });
}

function describeConnection(
  host: SidebarHostGroup["host"],
  snapshot: HostRuntimeSnapshot | null,
  t: TFunction,
): string {
  const status = snapshot?.connectionStatus ?? "idle";
  const active = status === "online" ? snapshot?.activeConnection : null;
  if (active?.type === "relay") return formatRelay(active.endpoint, t);

  const activeType =
    active?.type === "directTcp" && active.display === "LAN" ? "lan" : active?.type;
  const connection = activeType
    ? t(`sidebar.hostGroup.${activeType}`)
    : t(`common.connectionStatus.${status}`);
  const relays = host.connections.filter((entry) => entry.type === "relay");
  const configuredRelay =
    relays.find((relay) => relay.id === host.preferredConnectionId) ?? relays[0];
  return configuredRelay
    ? t("sidebar.hostGroup.withConfiguredRelay", {
        connection,
        relay: formatRelay(configuredRelay.relayEndpoint, t),
      })
    : connection;
}

export function SidebarHostGroupHeader({
  group,
  onToggle,
}: {
  group: SidebarHostGroup;
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { host, collapsed, key } = group;
  const snapshot = useHostRuntimeSnapshot(host.serverId);
  const detail = describeConnection(host, snapshot, t);
  const accessibilityState = useMemo(() => ({ expanded: !collapsed }), [collapsed]);
  const handlePress = useCallback(() => onToggle(key), [key, onToggle]);

  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={`${host.label}, ${detail}`}
      accessibilityState={accessibilityState}
      onPress={handlePress}
      style={styles.header}
      highlightStyle={styles.pressed}
      testID={`sidebar-host-group-toggle-${host.serverId}`}
    >
      <DensityIcon icon={Server} size="sm" color="foregroundMuted" />
      <View style={styles.labels}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {host.label}
          </Text>
          <HostStatusDot serverId={host.serverId} />
        </View>
        <Text style={styles.detail} numberOfLines={2} testID="sidebar-host-connection">
          {detail}
        </Text>
      </View>
      <DensityIcon
        icon={collapsed ? ChevronRight : ChevronDown}
        size="xs"
        color="foregroundMuted"
      />
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    minHeight: density.rowHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  pressed: {
    backgroundColor: theme.colors.surface2,
  },
  labels: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  detail: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
