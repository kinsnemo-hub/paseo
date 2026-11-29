import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import type { UsageDisplay } from "./display";
import { useUsageSetting } from "./setting";
import { UsageControls } from "./controls";
import { UsageList } from "./list";
import { MagpieDashboard } from "./magpie-dashboard";
import { useMagpieHistory } from "./magpie-history-query";
import { scopeUsageToPaseo } from "./paseo-usage-scope";
import type { UsageView } from "./types";
import type { UsageHistory } from "../../../../plugins/magpie-usage-source/shared/history";

export function UsageSection({
  serverId,
  title,
  view,
  display,
  onRefresh,
  testID,
}: {
  serverId: string;
  title: string;
  view: UsageView;
  display: UsageDisplay;
  onRefresh: () => void;
  testID?: string;
}) {
  const trailing = useMemo(
    () => <UsageControls serverId={serverId} view={view} onRefresh={onRefresh} />,
    [onRefresh, view, serverId],
  );

  return (
    <SettingsSection title={title} testID={testID} trailing={trailing}>
      <UsageBody serverId={serverId} view={view} display={display} onRefresh={onRefresh} />
    </SettingsSection>
  );
}

/** What a host's usage view shows: its reports, or why there are none. */
export function UsageBody({
  serverId,
  view,
  display,
  onRefresh,
}: {
  serverId: string;
  view: UsageView;
  display: UsageDisplay;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const setting = useUsageSetting(serverId);
  if (view.kind === "off")
    return (
      <View>
        <UsageMessage text={view.message} />
        {setting.error ? <Alert variant="error" description={setting.error.message} /> : null}
        <Button onPress={setting.turnOn}>{t("providerUsage.turnOn")}</Button>
      </View>
    );
  if (view.kind === "unavailable") {
    return <UsageMessage text={view.message} />;
  }

  if (view.kind === "loading") {
    return <UsageMessage text={t("providerUsage.loading")} />;
  }

  if (view.kind === "error") {
    return (
      <Alert
        size="sm"
        variant="error"
        title={t("providerUsage.errorTitle")}
        description={view.message}
      >
        <Button variant="outline" onPress={onRefresh}>
          {t("providerUsage.retry")}
        </Button>
      </Alert>
    );
  }

  return (
    <UsageReports
      key={serverId}
      serverId={serverId}
      view={view}
      display={display}
      onRefresh={onRefresh}
    />
  );
}

function UsageReports({
  serverId,
  view,
  display,
  onRefresh,
}: {
  serverId: string;
  view: Extract<UsageView, { kind: "ready" }>;
  display: UsageDisplay;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const subscriptionReports = useMemo(
    () => view.reports.filter((report) => report.sourceId !== "magpie"),
    [view.reports],
  );
  const magpieReports = useMemo(
    () => (scopeUsageToPaseo ? [] : view.reports.filter((report) => report.sourceId === "magpie")),
    [view.reports],
  );
  return (
    <View style={styles.reports}>
      {view.refreshFailed ? (
        <Alert size="sm" variant="error" title={t("providerUsage.refreshFailed")} />
      ) : null}
      {subscriptionReports.length > 0 ? (
        <SettingsSection
          title={t(scopeUsageToPaseo ? "providerUsage.sessionAccountTitle" : "providerUsage.title")}
          testID="usage-subscriptions"
          flush
        >
          <UsageList serverId={serverId} reports={subscriptionReports} display={display} />
        </SettingsSection>
      ) : null}
      <MagpieUsageSection
        serverId={serverId}
        display={display}
        legacyReports={magpieReports}
        hasSubscriptions={subscriptionReports.length > 0}
        onRefresh={onRefresh}
      />
    </View>
  );
}

function MagpieUsageSection({
  serverId,
  display,
  legacyReports,
  hasSubscriptions,
  onRefresh,
}: {
  serverId: string;
  display: UsageDisplay;
  legacyReports: Extract<UsageView, { kind: "ready" }>["reports"];
  hasSubscriptions: boolean;
  onRefresh: () => void;
}) {
  const { t } = useTranslation();
  const { supported, discovering, query } = useMagpieHistory(serverId);
  const history = supported ? query.data : undefined;
  const historyFailed = supported && query.isError;
  let content: React.ReactNode;
  if (history?.status === "available") {
    content = <MagpieDashboard history={history} />;
  } else if (scopeUsageToPaseo && history === null) {
    content = <UsageMessage text={t("magpieUsage.updateForPaseo")} />;
  } else if (legacyReports.length > 0) {
    content = <UsageList serverId={serverId} reports={legacyReports} display={display} />;
  }

  if (content) {
    return (
      <SettingsSection
        title={scopeUsageToPaseo ? t("magpieUsage.paseoTitle") : "Magpie"}
        testID="usage-magpie"
        flush
      >
        {historyFailed ? (
          <Alert size="sm" variant="error" title={t("providerUsage.refreshFailed")} />
        ) : null}
        {content}
      </SettingsSection>
    );
  }
  if (historyFailed) {
    return (
      <Alert size="sm" variant="error" title={t("providerUsage.errorTitle")}>
        <Button variant="outline" onPress={onRefresh}>
          {t("providerUsage.retry")}
        </Button>
      </Alert>
    );
  }
  if (hasSubscriptions) return null;
  return <EmptyUsageReports loading={discovering || query.isFetching} status={history?.status} />;
}

function EmptyUsageReports({
  loading,
  status,
}: {
  loading: boolean;
  status?: UsageHistory["status"];
}) {
  const { t } = useTranslation();
  if (loading) return <UsageMessage text={t("providerUsage.loading")} />;
  if (status === "missing") return <UsageMessage text={t("magpieUsage.noLog")} />;
  if (status === "off") return <UsageMessage text={t("providerUsage.off", { host: "Magpie" })} />;
  return <UsageMessage text={t("providerUsage.empty")} />;
}

export function UsageMessage({ text }: { text: string }) {
  return (
    <View style={[settingsStyles.card, styles.emptyCard]}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  reports: { gap: theme.spacing[3] },
  emptyCard: {
    padding: theme.spacing[4],
    alignItems: "center",
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));
