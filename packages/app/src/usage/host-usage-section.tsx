import { useTranslation } from "react-i18next";
import { builtinSidebarNavLabelKey } from "@/sidebar-nav/model";
import { useUsageDisplay } from "./display";
import { useHostUsage } from "./queries";
import { UsageSection } from "./usage-section";

/** A host's usage reports, for its settings page. */
export function HostUsageSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { view, refresh } = useHostUsage(serverId);
  const { display } = useUsageDisplay(view.kind === "ready" ? view.reports : []);
  return (
    <UsageSection
      serverId={serverId}
      title={t(builtinSidebarNavLabelKey("usage"))}
      view={view}
      display={display}
      onRefresh={refresh}
      testID="usage-card"
    />
  );
}
