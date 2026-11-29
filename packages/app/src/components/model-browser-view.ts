import {
  filterAndRankModelRows,
  getAllProviderModelRows,
  type ProviderSelectionModelRow,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";

export type ModelBrowserView =
  | { kind: "all" }
  | { kind: "provider"; providerId: string; providerLabel: string };

export type ModelBrowserListItem =
  | ProviderSelectionModelRow
  | { group: string; count: number; expanded: boolean; containsSelection: boolean };

export function partitionProviderModelRows(rows: ProviderSelectionModelRow[]) {
  const groups = new Map<string, ProviderSelectionModelRow[]>();
  const ungrouped: ProviderSelectionModelRow[] = [];
  for (const row of rows) {
    const groupName = row.modelGroup || /^([^/\s]+)\/[^/]+(?:\/[^/]+)*$/.exec(row.modelId)?.[1];
    if (!groupName) {
      ungrouped.push(row);
      continue;
    }
    const group = groups.get(groupName);
    if (group) group.push(row);
    else groups.set(groupName, [row]);
  }
  if (groups.size === 1 && !rows.some((row) => row.modelGroup)) {
    groups.clear();
    return { groups, ungrouped: rows };
  }
  return { groups, ungrouped };
}

export function buildProviderModelList(
  { groups, ungrouped }: ReturnType<typeof partitionProviderModelRows>,
  expandedGroups: ReadonlySet<string>,
  selectedProvider: string,
  selectedModel: string,
): ModelBrowserListItem[] {
  const items: ModelBrowserListItem[] = [];
  for (const [group, rows] of groups) {
    const expanded = expandedGroups.has(group);
    items.push({
      group,
      count: rows.length,
      expanded,
      containsSelection: rows.some(
        (row) => row.provider === selectedProvider && row.modelId === selectedModel,
      ),
    });
    if (expanded) {
      for (const row of rows) {
        items.push({
          ...row,
          modelGroup: group,
          modelLabel: modelLabelWithinGroup(row.modelLabel, group),
        });
      }
    }
  }
  items.push(...ungrouped);
  return items;
}

export function modelLabelWithinGroup(label: string, group: string): string {
  const separator = label.lastIndexOf(" · ");
  if (separator < 0) return label;
  const normalize = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, " ");
  return normalize(label.slice(separator + 3)) === normalize(group)
    ? label.slice(0, separator)
    : label;
}

export function resolveModelBrowserScrolling({
  isNative,
  isCompact,
}: {
  isNative: boolean;
  isCompact: boolean;
}): "sheet" | "independent" {
  return isNative && isCompact ? "sheet" : "independent";
}

/** A profile's model reference; used to match profiles back to model rows. */
export interface ModelProfileRef {
  provider: string;
  modelId: string;
}

/**
 * Groups profiles by `provider:modelId`, skipping profiles that name no model.
 * Pure so the model browser can test it apart from the component tree.
 */
export function groupProfilesByProviderModel<T extends ModelProfileRef>(
  refs: readonly T[],
): Map<string, T[]> {
  const lookup = new Map<string, T[]>();
  for (const ref of refs) {
    const modelId = ref.modelId.trim();
    if (!modelId) {
      continue;
    }
    const key = `${ref.provider}:${modelId}`;
    const existing = lookup.get(key);
    if (existing) {
      existing.push(ref);
    } else {
      lookup.set(key, [ref]);
    }
  }
  return lookup;
}

/** What the root view shows: the provider drill-down, or ranked cross-provider results. */
export type ModelBrowserAllView =
  | { kind: "browse" }
  | { kind: "searchResults"; rows: ProviderSelectionModelRow[] }
  | { kind: "noSearchMatches" };

export function resolveModelBrowserAllView({
  providers,
  normalizedQuery,
  isSearchFocused,
}: {
  providers: ProviderSelectorProvider[];
  normalizedQuery: string;
  isSearchFocused: boolean;
}): ModelBrowserAllView {
  if (!normalizedQuery && !isSearchFocused) {
    return { kind: "browse" };
  }
  const allRows = getAllProviderModelRows(providers);
  const rows = normalizedQuery ? filterAndRankModelRows(allRows, normalizedQuery) : allRows;
  if (rows.length === 0) {
    return { kind: "noSearchMatches" };
  }
  return { kind: "searchResults", rows };
}

/** Where the picker lands when it opens. A sole provider skips the redundant root view. */
export function resolveInitialModelBrowserView({
  providers,
  selectedProvider,
  selectedModel,
  hasProfiles,
}: {
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  hasProfiles: boolean;
}): ModelBrowserView {
  const singleProvider = providers.length === 1 ? providers[0] : undefined;
  if (singleProvider) {
    return {
      kind: "provider",
      providerId: singleProvider.id,
      providerLabel: singleProvider.label,
    };
  }

  if (hasProfiles) {
    return { kind: "all" };
  }

  if (selectedProvider.length > 0 && selectedModel.length > 0) {
    const provider = providers.find((entry) => entry.id === selectedProvider);
    if (provider) {
      return { kind: "provider", providerId: provider.id, providerLabel: provider.label };
    }
  }

  return { kind: "all" };
}
