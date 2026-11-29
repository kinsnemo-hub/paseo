import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type DimensionValue } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Alert } from "@/components/ui/alert";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { deriveIdentityColorName, identityColor } from "@/styles/identity-colors";
import { useMagpieHistory } from "./magpie-history-query";
import {
  usagePeriods,
  type TokenCounts,
  type UsageHistoryAvailable,
  type UsageHistoryPeriod,
  type UsagePeriod,
} from "../../../../plugins/magpie-usage-source/shared/history";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const volume = (value: TokenCounts) => value.input + value.output;
function colorFor(id: string) {
  if (id === "codex") return identityColor("blue");
  if (id === "dsh") return identityColor("teal");
  return identityColor(deriveIdentityColorName(id));
}
const percent = (value: number): DimensionValue => `${value * 100}%`;

export function MagpieUsageContent({
  serverId,
  onRefresh,
  children,
}: {
  serverId: string;
  onRefresh: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { supported, discovering, query } = useMagpieHistory(serverId);
  if (discovering) return <Text style={styles.muted}>{t("providerUsage.loading")}</Text>;
  if (!supported || query.data === null) return children;
  if (query.isError && !query.data) {
    return (
      <Alert size="sm" variant="error" title={t("providerUsage.errorTitle")}>
        <Button variant="outline" onPress={onRefresh}>
          {t("providerUsage.retry")}
        </Button>
      </Alert>
    );
  }
  const data = query.data;
  if (!data) return <Text style={styles.muted}>{t("providerUsage.loading")}</Text>;
  if (data.status !== "available") {
    return (
      <Text style={styles.muted}>
        {data.status === "off"
          ? t("providerUsage.off", { host: "Magpie" })
          : t("magpieUsage.noLog")}
      </Text>
    );
  }
  return (
    <>
      {query.isError ? (
        <Alert size="sm" variant="error" title={t("providerUsage.refreshFailed")} />
      ) : null}
      <MagpieDashboard history={data} />
    </>
  );
}

function formatBucket(label: string, locale: string | undefined) {
  if (!label.includes("-")) return label;
  return new Intl.DateTimeFormat(locale, {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${label}T00:00:00Z`));
}

function formatTimeZone(zone: string, date: string, locale: string | undefined) {
  try {
    const formatter = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      timeZoneName: "shortGeneric",
    });
    return (
      formatter
        .formatToParts(new Date(`${date}T12:00:00Z`))
        .find((part) => part.type === "timeZoneName")?.value ?? zone
    );
  } catch {
    return zone;
  }
}

export function MagpieDashboard({ history }: { history: UsageHistoryAvailable }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const number = new Intl.NumberFormat(locale);
  const hitRate = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const hit = (counts: TokenCounts) =>
    counts.input ? hitRate.format(counts.cacheRead / counts.input) : "—";
  const [period, setPeriod] = useState<UsagePeriod>("week");
  const [openHarnesses, setOpenHarnesses] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const handlePeriod = useCallback((value: UsagePeriod) => {
    setPeriod(value);
    setSelected(null);
  }, []);
  const setHarnessOpen = useCallback((id: string, open: boolean) => {
    setOpenHarnesses((current) => ({ ...current, [id]: open }));
  }, []);
  const data = history.periods[period];
  const { input, output, cacheRead } = data.harnesses.reduce(
    (sum, item) => ({
      input: sum.input + item.input,
      output: sum.output + item.output,
      cacheRead: sum.cacheRead + item.cacheRead,
    }),
    { input: 0, output: 0, cacheRead: 0 },
  );
  const first = data.buckets[0]?.label;
  const last = data.buckets.at(-1)?.label;
  const dateLabel =
    period === "today" || !first || first === last || !last
      ? formatBucket(history.date, locale)
      : `${formatBucket(first, locale)}–${formatBucket(last, locale)}`;
  const timeZone = formatTimeZone(history.timeZone, history.date, locale);
  return (
    <View style={styles.dashboard} testID="magpie-usage-dashboard">
      <View style={styles.rangeRow}>
        <SegmentedControl
          testID="magpie-usage-period-control"
          value={period}
          onValueChange={handlePeriod}
          options={usagePeriods.map((value) => ({
            value,
            label: t(`magpieUsage.periods.${value}`),
            testID: `magpie-usage-${value}`,
          }))}
        />
        <Text style={styles.muted}>
          Magpie · {dateLabel} · {timeZone}
        </Text>
      </View>
      <View style={styles.metrics}>
        <Metric
          label={t("magpieUsage.total")}
          value={compact.format(input + output)}
          exact={number.format(input + output)}
          testID="magpie-usage-total"
        />
        <Metric
          label={t("magpieUsage.inputOutput")}
          value={`${compact.format(input)} / ${compact.format(output)}`}
          exact={`${number.format(input)} / ${number.format(output)}`}
          divider
        />
        <Metric
          label={t("magpieUsage.cacheHit")}
          value={hit({ input, output, cacheRead })}
          exact={`${hit({ input, output, cacheRead })} (${number.format(cacheRead)} / ${number.format(input)})`}
          divider
        />
      </View>
      {data.harnesses.length === 0 ? (
        <Text style={styles.empty} testID="magpie-usage-empty">
          {t("magpieUsage.empty")}
        </Text>
      ) : (
        <>
          <UsageTrend data={data} period={period} selected={selected} onSelect={setSelected} />
          <View style={styles.breakdown}>
            <View style={styles.sectionHeader}>
              <Text style={styles.heading}>{t("magpieUsage.breakdown")}</Text>
              <Text style={styles.muted}>{t("magpieUsage.sorted")}</Text>
            </View>
            {data.harnesses.map((harness, index) => (
              <HarnessUsageRow
                key={harness.id}
                harness={harness}
                hitRate={hitRate}
                open={
                  Object.hasOwn(openHarnesses, harness.id) ? openHarnesses[harness.id] : index === 0
                }
                onOpenChange={setHarnessOpen}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function HarnessUsageRow({
  harness,
  hitRate,
  open,
  onOpenChange,
}: {
  harness: UsageHistoryPeriod["harnesses"][number];
  hitRate: Intl.NumberFormat;
  open: boolean;
  onOpenChange: (id: string, open: boolean) => void;
}) {
  const color = colorFor(harness.id);
  const Chevron = open ? ChevronDown : ChevronRight;
  const handlePress = useCallback(
    () => onOpenChange(harness.id, !open),
    [harness.id, onOpenChange, open],
  );
  return (
    <View style={styles.harness}>
      <PressHighlight
        accessibilityRole="button"
        aria-expanded={open}
        onPress={handlePress}
        testID={`magpie-usage-harness-${harness.id}`}
        style={styles.harnessHeader}
        highlightStyle={styles.selectedColumn}
      >
        <Chevron size={15} color={color} />
        <View style={[styles.swatch, { backgroundColor: color }]} />
        <Text style={styles.harnessName}>{harness.label}</Text>
        <UsageRowValue counts={harness} hitRate={hitRate} />
      </PressHighlight>
      {open ? (
        <View style={styles.models}>
          {harness.models.map((model) => (
            <View key={JSON.stringify([model.provider, model.model])} style={styles.model}>
              <View style={styles.modelHeader}>
                <View style={styles.modelName}>
                  <Text style={styles.value}>{model.model}</Text>
                  {model.provider ? <Text style={styles.muted}>{model.provider}</Text> : null}
                </View>
                <UsageRowValue counts={model} hitRate={hitRate} />
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    { width: percent(volume(model) / volume(harness)), backgroundColor: color },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function UsageRowValue({ counts, hitRate }: { counts: TokenCounts; hitRate: Intl.NumberFormat }) {
  const { t } = useTranslation();
  const hit = counts.input ? hitRate.format(counts.cacheRead / counts.input) : "—";
  return (
    <View style={styles.valueGroup}>
      <Text style={styles.value}>{compact.format(volume(counts))}</Text>
      <Text style={styles.muted}>
        {t("magpieUsage.cacheHit")} {hit}
      </Text>
    </View>
  );
}

function Metric({
  label,
  value,
  exact,
  divider,
  testID,
}: {
  label: string;
  value: string;
  exact: string;
  divider?: boolean;
  testID?: string;
}) {
  return (
    <View
      style={[styles.metric, divider && styles.metricDivider]}
      accessible
      accessibilityLabel={`${label}, ${exact}`}
    >
      <Text style={styles.muted}>{label}</Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={styles.metricValue}
        testID={testID}
      >
        {value}
      </Text>
    </View>
  );
}

function UsageTrend({
  data,
  period,
  selected,
  onSelect,
}: {
  data: UsageHistoryPeriod;
  period: UsagePeriod;
  selected: string | null;
  onSelect: (label: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const chart = data.buckets.map(({ label, tokens }) => {
    const parts = data.harnesses.flatMap(({ id, label: name }) =>
      tokens[id] > 0 ? [{ id, name, value: tokens[id] }] : [],
    );
    return { label, parts, total: parts.reduce((sum, part) => sum + part.value, 0) };
  });
  const handleSelect = useCallback(
    (label: string) => onSelect(selected === label ? null : label),
    [onSelect, selected],
  );
  const number = new Intl.NumberFormat(locale);
  const maximum = Math.max(1, ...chart.map((bucket) => bucket.total));
  const unit = 10 ** Math.floor(Math.log10(maximum / 3));
  const step = Math.max(1, Math.ceil(maximum / (3 * unit)) * unit);
  const active = chart.find(({ label }) => label === selected);
  const tickStride = Math.max(1, Math.ceil(chart.length / (period === "month" ? 5 : 4)));
  return (
    <View testID="magpie-usage-trend">
      <View style={styles.sectionHeader}>
        <Text style={styles.heading}>{t("magpieUsage.trend")}</Text>
        <View style={styles.legend}>
          {data.harnesses.map(({ id, label }) => (
            <View key={id} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: colorFor(id) }]} />
              <Text style={styles.muted}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <Text style={styles.unit}>Token</Text>
      <View style={styles.chartRow}>
        <View style={styles.axis}>
          {[3, 2, 1, 0].map((tick) => (
            <Text key={tick} style={styles.axisLabel}>
              {compact.format(step * tick)}
            </Text>
          ))}
        </View>
        <View style={styles.chartBody}>
          <View pointerEvents="none" style={styles.gridlines}>
            {[3, 2, 1, 0].map((tick) => (
              <View key={tick} style={styles.gridline} />
            ))}
          </View>
          <View style={styles.columns}>
            {chart.map((bucket) => (
              <UsageChartColumn
                key={bucket.label}
                bucket={bucket}
                scale={3 * step}
                active={selected === bucket.label}
                caption={`${formatBucket(bucket.label, locale)} · ${number.format(bucket.total)} Token${bucket.parts.map((part) => ` · ${part.name} ${number.format(part.value)}`).join("")}`}
                onPress={handleSelect}
              />
            ))}
          </View>
          <View style={styles.ticks} accessible={false}>
            {chart.map(({ label }, index) => {
              if (index % tickStride !== 0 && index !== chart.length - 1) return null;
              if (
                index > 0 &&
                index !== chart.length - 1 &&
                chart.length - 1 - index < tickStride / 2 + 1
              )
                return null;
              const last = index > 0 && index === chart.length - 1;
              return (
                <Text
                  key={label}
                  style={[
                    styles.tickLabel,
                    last ? styles.lastTick : { left: percent(index / chart.length) },
                  ]}
                >
                  {formatBucket(label, locale)}
                </Text>
              );
            })}
          </View>
        </View>
      </View>
      {active ? (
        <Text style={styles.selection} accessibilityLiveRegion="polite">
          {formatBucket(active.label, locale)} · {compact.format(active.total)} Token
          {active.parts.map((part) => ` · ${part.name} ${compact.format(part.value)}`).join("")}
        </Text>
      ) : null}
    </View>
  );
}

function UsageChartColumn({
  bucket,
  scale,
  active,
  caption,
  onPress,
}: {
  bucket: { label: string; total: number; parts: { id: string; value: number }[] };
  scale: number;
  active: boolean;
  caption: string;
  onPress: (label: string) => void;
}) {
  const { label, total, parts } = bucket;
  const handlePress = useCallback(() => onPress(label), [label, onPress]);
  return (
    <PressHighlight
      style={[styles.column, active && styles.selectedColumn]}
      highlightStyle={styles.selectedColumn}
      onPress={handlePress}
      accessibilityRole="button"
      aria-selected={active}
      accessibilityLabel={caption}
    >
      <View style={[styles.stack, { height: percent(total / scale) }]}>
        {parts.map((part) => (
          <View
            key={part.id}
            style={[{ height: percent(part.value / total), backgroundColor: colorFor(part.id) }]}
          />
        ))}
      </View>
    </PressHighlight>
  );
}

const chartHeight = 136;
const styles = StyleSheet.create((theme) => ({
  dashboard: { gap: theme.spacing[4] },
  rangeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  metrics: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: theme.spacing[3],
  },
  metric: { flex: 1, minWidth: 0, gap: theme.spacing[1], paddingRight: theme.spacing[2] },
  metricDivider: {
    borderLeftWidth: 1,
    borderColor: theme.colors.border,
    paddingLeft: theme.spacing[2],
  },
  metricValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  unit: {
    marginTop: theme.spacing[2],
    marginBottom: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  chartRow: { flexDirection: "row", gap: theme.spacing[2] },
  chartBody: { flex: 1, minWidth: 0, position: "relative" },
  axis: {
    height: chartHeight + 12,
    marginTop: -6,
    minWidth: 31,
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  axisLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  gridlines: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: chartHeight,
    justifyContent: "space-between",
  },
  gridline: { borderBottomWidth: 1, borderColor: theme.colors.border },
  columns: { height: chartHeight, flexDirection: "row" },
  column: {
    flex: 1,
    height: chartHeight,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  selectedColumn: { backgroundColor: theme.colors.surface2 },
  stack: {
    width: "72%",
    maxWidth: 24,
    flexDirection: "column-reverse",
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    overflow: "hidden",
  },
  ticks: { height: 19, marginTop: theme.spacing[1], position: "relative" },
  tickLabel: {
    position: "absolute",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  lastTick: { right: 0 },
  selection: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingTop: theme.spacing[2],
  },
  empty: {
    color: theme.colors.foregroundMuted,
    paddingVertical: theme.spacing[4],
    textAlign: "center",
  },
  breakdown: { gap: theme.spacing[1] },
  harness: { borderTopWidth: 1, borderColor: theme.colors.border },
  harnessHeader: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  harnessName: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  valueGroup: { alignItems: "flex-end", flexShrink: 0 },
  value: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  models: { paddingLeft: theme.spacing[4], paddingBottom: theme.spacing[2], gap: theme.spacing[2] },
  model: { gap: theme.spacing[1] },
  modelHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  modelName: { flex: 1, minWidth: 0 },
  track: { height: 3, borderRadius: 2, backgroundColor: theme.colors.surface2, overflow: "hidden" },
  fill: { height: 3, borderRadius: 2 },
}));
