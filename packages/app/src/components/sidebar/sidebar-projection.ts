import type { TFunction } from "i18next";
import { buildStatusGroups } from "@/hooks/sidebar-status-view-model";
import {
  splitPinnedSidebarGroups,
  type PinnedSidebarGroups,
  type PinnedSidebarKeys,
} from "@/hooks/use-sidebar-pins";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import type { SidebarGroupMode } from "@/stores/sidebar-view-store";
import type { HostProfile } from "@/types/host-connection";
import {
  resolveSidebarProjectIconTargets,
  type SidebarProjectIconTarget,
} from "@/utils/sidebar-project-row-model";
import {
  buildSidebarShortcutSections,
  type SidebarShortcutModel,
  type SidebarShortcutSection,
} from "@/utils/sidebar-shortcuts";
import { statusWorkspaceGroups, type SidebarWorkspaceGroup } from "./sidebar-labels";

export interface SidebarHostGroup {
  key: string;
  host: SidebarHostProfile;
  projects: SidebarProjectEntry[];
  collapsed: boolean;
}

type SidebarHostProfile = Pick<
  HostProfile,
  "serverId" | "label" | "connections" | "preferredConnectionId"
>;

export interface SidebarProjection {
  pinnedGroups: PinnedSidebarGroups;
  hostGroups: SidebarHostGroup[];
  workspaceGroups: SidebarWorkspaceGroup[];
  /**
   * The project icons this projection needs fetched, keyed by `projectViewKey` — one per project,
   * whatever the mode groups by. It sits here rather than beside `useProjectIcons` in the list
   * because it is the same `projects` the rows above are projected from: a mode that renders a
   * row can only ever ask for an icon this list already covers. It used to be derived in the
   * list, under a `groupMode === "status"` gate written when status was the only mode that put
   * icons on rows.
   */
  projectIconTargets: SidebarProjectIconTarget[];
  shortcutModel: SidebarShortcutModel;
}

export interface SidebarProjectionInput {
  projects: SidebarProjectEntry[];
  hosts: readonly SidebarHostProfile[];
  pinnedKeys: PinnedSidebarKeys;
  pinnedWorkspaceOrder: string[];
  workspaceEntriesByKey: ReadonlyMap<string, SidebarWorkspaceEntry>;
  projectNamesByViewKey: Map<string, string>;
  groupMode: SidebarGroupMode;
  pinnedCollapsed: boolean;
  collapsedProjectKeys: ReadonlySet<string>;
  collapsedWorkspaceGroupKeys: ReadonlySet<string>;
  t: TFunction;
}

export function buildSidebarProjection(input: SidebarProjectionInput): SidebarProjection {
  const pinnedGroups = splitPinnedSidebarGroups({
    projects: input.projects,
    keys: input.pinnedKeys,
    pinnedWorkspaceOrder: input.pinnedWorkspaceOrder,
  });
  const pinnedWorkspaceKeys = new Set(input.pinnedKeys.pinnedWorkspaceKeys);
  const unpinnedWorkspaces = Array.from(input.workspaceEntriesByKey.values()).filter(
    (workspace) => !pinnedWorkspaceKeys.has(workspace.workspaceKey),
  );
  // One switch decides both what the list groups by and what the keyboard shortcuts walk, so the
  // two cannot disagree and a new grouping mode is a compile error here rather than a silent
  // fall-through to the project rows.
  const workspaceGroups = buildWorkspaceGroups(input, unpinnedWorkspaces);
  const hostGroups =
    input.groupMode === "project"
      ? buildHostGroups(
          pinnedGroups.unpinnedProjects,
          input.hosts,
          input.collapsedWorkspaceGroupKeys,
        )
      : [];

  const sections: SidebarShortcutSection[] = [];
  if (!input.pinnedCollapsed) {
    sections.push({ workspaces: pinnedGroups.pinnedChats });
  }
  if (input.groupMode === "project") {
    for (const group of hostGroups) {
      if (group.collapsed) continue;
      for (const project of group.projects) {
        sections.push({
          workspaces: project.workspaces,
          collapsed: input.collapsedProjectKeys.has(project.viewKey),
        });
      }
    }
  } else {
    sections.push(
      ...workspaceGroups.map((group) => ({
        workspaces: group.rows,
        collapsed: input.collapsedWorkspaceGroupKeys.has(group.key),
      })),
    );
  }

  return {
    pinnedGroups,
    hostGroups,
    workspaceGroups,
    projectIconTargets: resolveSidebarProjectIconTargets(input.projects),
    shortcutModel: buildSidebarShortcutSections({ sections }),
  };
}

function buildHostGroups(
  projects: SidebarProjectEntry[],
  hosts: SidebarProjectionInput["hosts"],
  collapsedKeys: ReadonlySet<string>,
): SidebarHostGroup[] {
  const projectsByHost = new Map<string, SidebarProjectEntry[]>();
  for (const project of projects) {
    const workspacesByHost = new Map<string, SidebarWorkspacePlacement[]>();
    for (const workspace of project.workspaces) {
      const workspaces = workspacesByHost.get(workspace.serverId) ?? [];
      workspaces.push(workspace);
      workspacesByHost.set(workspace.serverId, workspaces);
    }
    for (const placement of project.hosts) {
      const hostProjects = projectsByHost.get(placement.serverId) ?? [];
      hostProjects.push(
        project.hosts.length === 1
          ? project
          : {
              ...project,
              hosts: [placement],
              projectName: placement.projectName ?? project.projectName,
              iconWorkingDir: placement.iconWorkingDir,
              workspaces: workspacesByHost.get(placement.serverId) ?? [],
            },
      );
      projectsByHost.set(placement.serverId, hostProjects);
    }
  }

  return hosts.flatMap((host) => {
    const hostProjects = projectsByHost.get(host.serverId);
    if (!hostProjects) return [];
    const key = `host:${host.serverId}`;
    return [{ key, host, projects: hostProjects, collapsed: collapsedKeys.has(key) }];
  });
}

/** Status mode groups individual rows. Project mode uses host groups. */
function buildWorkspaceGroups(
  input: SidebarProjectionInput,
  unpinnedWorkspaces: SidebarWorkspaceEntry[],
): SidebarWorkspaceGroup[] {
  switch (input.groupMode) {
    case "project":
      return [];
    case "status":
      return statusWorkspaceGroups(
        buildStatusGroups(unpinnedWorkspaces, input.projectNamesByViewKey, input.t),
      );
  }
}
