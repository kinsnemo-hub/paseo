import { useCallback, useMemo, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";
import { ChevronRight, RotateCw, Send, Server } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  AdaptiveModalSheet,
  FULL_SHEET_SNAP_POINTS,
  SheetHeaderIconButton,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { useToast } from "@/contexts/toast-context";
import type { AggregatedAgent } from "@/hooks/use-aggregated-agents";
import { useAgentHistory } from "@/hooks/use-agent-history";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { generateMessageId } from "@/types/stream";
import {
  createConversationFileShare,
  type ConversationShareFile,
  type ConversationSharePhase,
} from "./share-transfer";

const PAGE_SIZE = 40;
const ThemedServer = withUnistyles(Server);
const ThemedChevronRight = withUnistyles(ChevronRight);
const mutedIconProps = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function ShareToConversationSheet({
  visible,
  sourceServerId,
  file,
  onClose,
}: {
  visible: boolean;
  sourceServerId: string;
  file: ConversationShareFile;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const hosts = useHosts();
  const [selectedHostId, setSelectedHostId] = useState<string | null>(null);
  const selectedHost = hosts.find((host) => host.serverId === selectedHostId);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [recipient, setRecipient] = useState<AggregatedAgent | null>(null);
  const [phase, setPhase] = useState<ConversationSharePhase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const transfer = useRef<ReturnType<typeof createConversationFileShare> | null>(null);
  const query = useDebouncedValue(search.trim(), 200);
  const history = useAgentHistory({
    enabled: visible && Boolean(selectedHost),
    serverId: selectedHost?.serverId,
    search: query,
    keepOfflineHistory: true,
  });
  const { refreshAll, loadMore } = history;
  const disconnected = t("workspace.terminal.hostDisconnected");
  const tooLarge = t("fileShare.tooLarge", { fileName: file.fileName });
  const offlineServers = new Set(history.hostErrors.map(({ serverId }) => serverId));
  const term = query.toLocaleLowerCase();
  const matches = history.agents.filter((agent) => {
    if (
      agent.serverId !== selectedHost?.serverId ||
      agent.archivedAt ||
      offlineServers.has(agent.serverId)
    )
      return false;
    if (history.isSearchSupported || !query) return true;
    return `${agent.title ?? ""} ${agent.cwd}`.toLocaleLowerCase().includes(term);
  });
  const titleFor = useCallback(
    (agent: AggregatedAgent) => agent.title?.trim() || t("importSession.preview.untitledSession"),
    [t],
  );

  const handleSend = useCallback(async () => {
    if (!recipient || pending.current) return;
    const runtime = getHostRuntimeStore();
    const destination = runtime.getClient(recipient.serverId);
    if (!destination?.isConnected) {
      setError(t("fileShare.destinationOffline", { host: recipient.serverLabel }));
      return;
    }
    const source = runtime.getClient(sourceServerId);
    pending.current = true;
    setError(null);
    setPhase("reading");
    transfer.current ??= createConversationFileShare({
      file,
      agentId: recipient.id,
      messageId: generateMessageId(),
      text: t("fileShare.message"),
    });
    try {
      await transfer.current({
        source: source?.isConnected ? source : null,
        destination,
        onPhase: setPhase,
        errors: {
          disconnected,
          tooLarge,
          incomplete: t("fileShare.incomplete"),
          upload: t("fileShare.uploadFailed"),
        },
      });
      toast.show(
        t("fileShare.sent", {
          conversation: titleFor(recipient),
        }),
      );
      transfer.current = null;
      setRecipient(null);
      setSelectedHostId(null);
      setSearch("");
      setLimit(PAGE_SIZE);
      onClose();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : t("fileShare.failed");
      setError(message);
      toast.error(message);
    } finally {
      pending.current = false;
      setPhase(null);
    }
  }, [disconnected, file, onClose, recipient, sourceServerId, t, titleFor, toast, tooLarge]);

  const selectHost = useCallback((serverId: string | null) => {
    if (pending.current) return;
    Keyboard.dismiss();
    transfer.current = null;
    setSelectedHostId(serverId);
    setRecipient(null);
    setError(null);
    setSearch("");
    setLimit(PAGE_SIZE);
  }, []);
  const backToHosts = useCallback(() => selectHost(null), [selectHost]);
  const handleClose = useCallback(() => {
    // Keep an in-flight or failed transfer available to resume from the same recipient.
    if (!transfer.current) backToHosts();
    onClose();
  }, [backToHosts, onClose]);
  const handleBack = useCallback(() => {
    if (!selectedHostId || pending.current) return false;
    backToHosts();
    return true;
  }, [backToHosts, selectedHostId]);
  const updateSearch = useCallback((value: string) => {
    setSearch(value);
    setLimit(PAGE_SIZE);
  }, []);
  const refresh = useCallback(() => void refreshAll(), [refreshAll]);
  const selectRecipient = useCallback((agent: AggregatedAgent) => {
    if (pending.current) return;
    transfer.current = null;
    setRecipient(agent);
    setError(null);
  }, []);
  const showMore = useCallback(() => {
    if (matches.length > limit) setLimit(limit + PAGE_SIZE);
    else loadMore();
  }, [loadMore, limit, matches.length]);
  const send = useCallback(() => void handleSend(), [handleSend]);
  const header = useMemo<SheetHeader>(
    () => ({
      title: selectedHost?.label ?? t("fileShare.chooseHost"),
      subtitle: (
        <Text numberOfLines={1} style={styles.secondary}>
          {file.fileName}
        </Text>
      ),
      ...(selectedHost
        ? {
            back: { onPress: backToHosts, label: t("fileShare.backToHosts") },
            search: {
              placeholder: t("fileShare.search"),
              onChange: updateSearch,
              resetKey: selectedHost.serverId,
            },
            actions: (
              <SheetHeaderIconButton
                icon={RotateCw}
                label={t("importSession.actions.refresh")}
                busy={history.isRevalidating}
                onPress={refresh}
              />
            ),
          }
        : {}),
    }),
    [backToHosts, file.fileName, history.isRevalidating, refresh, selectedHost, t, updateSearch],
  );
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {recipient ? (
          <View style={styles.details}>
            <Text numberOfLines={1} style={styles.title}>
              {titleFor(recipient)}
            </Text>
            <Text numberOfLines={1} style={styles.secondary}>
              {recipient.serverLabel}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        <Button
          leftIcon={Send}
          disabled={!recipient || !!phase}
          loading={!!phase}
          onPress={send}
          testID="share-to-conversation-send"
        >
          {phase ? t(`fileShare.${phase}`) : t("fileShare.send")}
        </Button>
      </View>
    ),
    [error, phase, recipient, send, t, titleFor],
  );

  const conversations = (
    <>
      {history.hostErrors.length > 0 ? (
        <Text style={styles.secondary}>{t("fileShare.hostUnavailable")}</Text>
      ) : null}
      {history.isInitialLoad ? (
        <Text style={styles.secondary}>{t("fileShare.loading")}</Text>
      ) : null}
      {matches.length === 0 && !history.isInitialLoad && history.hostErrors.length === 0 ? (
        <Text style={styles.secondary}>
          {history.isError ? t("fileShare.listFailed") : t("fileShare.empty")}
        </Text>
      ) : null}
      {matches.slice(0, limit).map((agent) => (
        <RecipientRow
          key={`${agent.serverId}:${agent.id}`}
          agent={agent}
          title={titleFor(agent)}
          selected={agent.serverId === recipient?.serverId && agent.id === recipient.id}
          disabled={!!phase}
          onSelect={selectRecipient}
        />
      ))}
      {matches.length > limit || history.hasMore ? (
        <Button variant="outline" loading={history.isLoadingMore} onPress={showMore}>
          {t("importSession.actions.loadMore")}
        </Button>
      ) : null}
    </>
  );

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={handleClose}
      onBack={handleBack}
      snapPoints={FULL_SHEET_SNAP_POINTS}
      testID="share-to-conversation-sheet"
      header={header}
      footer={selectedHost ? footer : null}
    >
      {selectedHost ? (
        <View key={selectedHost.serverId} testID="share-conversation-directory">
          {conversations}
        </View>
      ) : (
        <View testID="share-host-directory">
          {hosts.length > 0 ? (
            hosts.map((host) => (
              <ShareHostRow key={host.serverId} host={host} onSelect={selectHost} />
            ))
          ) : (
            <Text style={styles.secondary}>{t("fileShare.noHosts")}</Text>
          )}
        </View>
      )}
    </AdaptiveModalSheet>
  );
}

function ShareHostRow({
  host,
  onSelect,
}: {
  host: HostProfile;
  onSelect: (serverId: string) => void;
}) {
  const { t } = useTranslation();
  const status = useHostRuntimeConnectionStatus(host.serverId);
  const select = useCallback(() => onSelect(host.serverId), [host.serverId, onSelect]);
  const description = t(`common.connectionStatus.${status === "idle" ? "offline" : status}`);
  return (
    <PressHighlight
      accessibilityRole="button"
      onPress={select}
      style={styles.hostRow}
      highlightStyle={styles.selected}
    >
      <View style={styles.hostIcon}>
        <ThemedServer size={ICON_SIZE.md} uniProps={mutedIconProps} />
      </View>
      <View style={styles.hostDetails}>
        <Text numberOfLines={1} style={styles.title}>
          {host.label}
        </Text>
        <Text style={styles.secondary}>{description}</Text>
      </View>
      <ThemedChevronRight size={ICON_SIZE.sm} uniProps={mutedIconProps} />
    </PressHighlight>
  );
}

function RecipientRow({
  agent,
  title,
  selected,
  disabled,
  onSelect,
}: {
  agent: AggregatedAgent;
  title: string;
  selected: boolean;
  disabled: boolean;
  onSelect: (agent: AggregatedAgent) => void;
}) {
  const select = useCallback(() => {
    if (!selected) onSelect(agent);
  }, [agent, onSelect, selected]);
  const accessibilityState = useMemo(() => ({ selected, disabled }), [selected, disabled]);
  const rowStyle = useMemo(() => [styles.row, selected && styles.selected], [selected]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={select}
      style={rowStyle}
      highlightStyle={styles.selected}
    >
      <Text numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      <Text numberOfLines={1} style={styles.secondary}>
        {agent.cwd}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  hostRow: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
  },
  hostIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  hostDetails: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  selected: { backgroundColor: theme.colors.surface2 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  secondary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  details: { gap: theme.spacing[1] },
  footer: { gap: theme.spacing[2] },
}));
