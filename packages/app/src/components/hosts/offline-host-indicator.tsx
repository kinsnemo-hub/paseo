import { XCircle } from "lucide-react-native";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { Theme } from "@/styles/theme";

const ThemedXCircle = withUnistyles(XCircle);
const offlineIconProps = (theme: Theme) => ({
  size: theme.iconSize.sm,
  color: theme.colors.destructive,
});

export function OfflineHostIndicator({ serverId }: { serverId: string }) {
  const isConnected = useHostRuntimeIsConnected(serverId);
  const { t } = useTranslation();
  if (isConnected) return null;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={t("agentPanel.states.hostUnreachable")}
      testID="offline-host-indicator"
    >
      <ThemedXCircle uniProps={offlineIconProps} />
    </View>
  );
}
