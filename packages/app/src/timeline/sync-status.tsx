import type { Theme } from "@/styles/theme";
import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type { AgentScreenReadySyncState } from "@/hooks/use-agent-screen-state-machine";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ToastViewport, type ToastState } from "@/components/toast-host";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionFailure,
  type HostConnectionFailure,
} from "@/runtime/host-runtime";

const spinnerColor = (theme: Theme) => ({ color: theme.colors.foreground });
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const keepUntilSynchronized = () => {};

export function TimelineSyncStatus({
  serverId,
  sync,
  toast,
  onDismiss,
}: {
  serverId: string;
  sync: AgentScreenReadySyncState | null;
  toast: ToastState | null;
  onDismiss: (id: number) => void;
}) {
  const { t } = useTranslation();
  const connectionFailure = useHostRuntimeConnectionFailure(serverId);
  const retryConnection = useCallback(
    () => void getHostRuntimeStore().retryHostConnection(serverId),
    [serverId],
  );
  let state: "reconnecting" | "updating" | HostConnectionFailure | null = null;
  if (sync?.status === "reconnecting") {
    state = connectionFailure ?? "reconnecting";
  } else if (sync?.status === "catching_up" && sync.ui === "status") state = "updating";
  const label = state ? t(`agentPanel.states.${state}`) : null;
  const syncToast = useMemo<ToastState | null>(() => {
    if (!state || !label) return null;
    if (state === "connectionTimedOut" || state === "hostUnreachable") {
      return {
        id: 3,
        content: (
          <View style={styles.retryRow}>
            <Text style={styles.message}>{label}</Text>
            <Button size="sm" variant="outline" onPress={retryConnection}>
              {t("common.actions.retry")}
            </Button>
          </View>
        ),
        nativeMessage: null,
        variant: "warning",
        durationMs: null,
        testID:
          state === "hostUnreachable"
            ? "agent-host-unreachable-toast"
            : "agent-connection-timeout-toast",
      };
    }
    return {
      id: state === "reconnecting" ? 1 : 2,
      content: label,
      nativeMessage: label,
      icon: <ThemedLoadingSpinner size={18} uniProps={spinnerColor} />,
      variant: "default",
      durationMs: null,
      testID: `agent-${state}-toast`,
    };
  }, [state, label, retryConnection, t]);
  return (
    <ToastViewport
      toast={toast ?? syncToast}
      onDismiss={toast ? onDismiss : keepUntilSynchronized}
      placement="panel"
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  retryRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  message: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
}));
