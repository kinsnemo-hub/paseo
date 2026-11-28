import { Text } from "react-native";
import {
  cloneElement,
  forwardRef,
  useCallback,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
} from "react";
import { useTranslation } from "react-i18next";
import { Folder } from "lucide-react-native";
import type {
  CodeBlockRendererProps,
  LinkRendererProps,
  MarkdownRenderers,
} from "react-native-enriched-markdown";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  useAssistantFileLinkEnvironment,
  useFileLink,
  type InlinePathTarget,
} from "@/assistant-file-links";
import { MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE } from "@/assistant-selection-copy/markup";
import { useForgeShorthand } from "@/git/forge-shorthand";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { HighlightedCodeBlock } from "@/components/highlighted-code-block";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  useContextMenu,
} from "@/components/ui/context-menu";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { openDesktopTarget, useDesktopOpenTargets } from "@/workspace/desktop-open-targets";
import { resolveWorkspaceFilePaths } from "@/workspace/file-open";
import type { Theme } from "@/styles/theme";
import { MermaidFence } from "./fence/mermaid";
import { isRecognizedLink, markdownLinkSource } from "./source";

const ThemedCodeBlock = withUnistyles(HighlightedCodeBlock);
const codeStyle = (theme: Theme) => ({
  inheritedStyles: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
  },
  textStyle: { backgroundColor: theme.colors.surface2, padding: 12, borderRadius: 8 },
});
function WebCodeBlock({ code, language }: CodeBlockRendererProps) {
  if (language?.toLowerCase() === "mermaid") return <MermaidFence code={code} />;
  return <ThemedCodeBlock code={code} language={language} uniProps={codeStyle} />;
}

// The library styles links inline, so a stylesheet :hover rule cannot underline them.
const LINK_HOVER_STYLE = { textDecoration: "underline" } as const;

function WebLink({ link, anchorProps, children }: LinkRendererProps) {
  const forgeShorthand = useForgeShorthand();
  // A forge reference like `#12` carries its web URL so hover, copy and new-tab opens work.
  const forgeUrl = link.sourceType === "text" ? forgeShorthand?.resolve(link.url) : null;
  const { tooltipPath, onHoverIn, canResolveFile, resolveTarget } = useFileLink(
    forgeUrl ? markdownLinkSource(forgeUrl) : markdownLinkSource(link.url, link.sourceType),
  );
  const tooltip = forgeUrl ?? tooltipPath;
  const [hovered, setHovered] = useState(false);
  const handleMouseEnter = useCallback(() => setHovered(true), []);
  const handleMouseLeave = useCallback(() => setHovered(false), []);
  const anchorStyle = useMemo(
    () => ({
      ...anchorProps.style,
      overflowWrap: "anywhere" as const,
      ...(hovered ? LINK_HOVER_STYLE : null),
    }),
    [anchorProps.style, hovered],
  );
  // Selection copy pastes a link Paseo recognized as the text the reply showed.
  const recognized = isRecognizedLink(link);
  const copyAnchorProps = useMemo(
    () =>
      recognized
        ? { ...anchorProps, [MARKDOWN_COPY_RECOGNIZED_LINK_ATTRIBUTE]: "true" }
        : anchorProps,
    [anchorProps, recognized],
  );
  const anchor = (
    <a
      {...copyAnchorProps}
      href={forgeUrl ?? anchorProps.href}
      style={anchorStyle}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
    </a>
  );
  return (
    <Tooltip delayDuration={400}>
      <TooltipTrigger asChild onHoverIn={onHoverIn}>
        <InlineLinkTrigger>
          {canResolveFile ? <FileLinkMenu anchor={anchor} resolveTarget={resolveTarget} /> : anchor}
        </InlineLinkTrigger>
      </TooltipTrigger>
      {tooltip ? (
        <TooltipContent side="top" align="start" maxWidth={520}>
          <Text selectable={false} style={styles.tooltipPath}>
            {tooltip}
          </Text>
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}

type FileLinkAnchor = ReactElement<ComponentProps<"a">>;

function FileLinkMenu({
  anchor,
  resolveTarget,
}: {
  anchor: FileLinkAnchor;
  resolveTarget: () => Promise<InlinePathTarget | null>;
}) {
  const { t } = useTranslation();
  const { serverId, workspaceRoot, toast } = useAssistantFileLinkEnvironment();
  const isLocalExecution = useIsLocalDaemon(serverId ?? "");
  const { targets } = useDesktopOpenTargets({ isLocalExecution, workspacePath: workspaceRoot });
  const fileManager = targets.find((target) => target.kind === "file-manager");
  if (!workspaceRoot || !fileManager) return anchor;

  async function reveal() {
    if (!workspaceRoot || !fileManager) return;
    try {
      const target = await resolveTarget();
      if (!target) return;
      const filePath =
        target.path.startsWith("~/") || target.path === "~"
          ? target.path
          : resolveWorkspaceFilePaths({ path: target.path, workspaceRoot })?.absolutePath;
      if (!filePath) throw new Error(t("workspace.fileExplorer.errors.revealFailed"));
      await openDesktopTarget({
        editorId: fileManager.id,
        workspacePath: workspaceRoot,
        filePath,
      });
    } catch (cause) {
      toast?.error(
        cause instanceof Error ? cause.message : t("workspace.fileExplorer.errors.revealFailed"),
      );
    }
  }

  return (
    <ContextMenu compactMode="popover">
      <FileLinkMenuTrigger
        anchor={anchor}
        label={t("workspace.fileActions.revealIn", { target: fileManager.label })}
        onReveal={reveal}
      />
    </ContextMenu>
  );
}

function FileLinkMenuTrigger({
  anchor,
  label,
  onReveal,
}: {
  anchor: FileLinkAnchor;
  label: string;
  onReveal: () => Promise<void>;
}) {
  const menu = useContextMenu();
  return (
    <>
      {cloneElement(anchor, {
        onContextMenu(event) {
          event.preventDefault();
          event.stopPropagation();
          menu.setAnchorRect({ x: event.pageX, y: event.pageY, width: 0, height: 0 });
          menu.setOpen(true);
        },
      })}
      {menu.open ? (
        <ContextMenuContent>
          <ContextMenuItem leading={<Folder size={16} />} onSelect={() => void onReveal()}>
            {label}
          </ContextMenuItem>
        </ContextMenuContent>
      ) : null}
    </>
  );
}
// TooltipTrigger also supplies native Pressable handlers; forward only DOM events.
// A View renders a div, which is invalid inside the library's prose paragraphs.
const InlineLinkTrigger = forwardRef<HTMLSpanElement, ComponentProps<"span">>(
  function InlineLinkTrigger({ children, onMouseEnter, onMouseLeave, onFocus, onBlur }, ref) {
    return (
      <span
        ref={ref}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        {children}
      </span>
    );
  },
);
const styles = StyleSheet.create((theme) => ({
  tooltipPath: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
  },
}));

export const WEB_RENDERERS: MarkdownRenderers = { codeBlock: WebCodeBlock, link: WebLink };
