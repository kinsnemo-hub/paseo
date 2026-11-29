/** @vitest-environment jsdom */
import { type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AdaptiveModalSheetProps } from "@/components/adaptive-modal-sheet";
import { ShareToConversationSheet } from "./share-to-conversation";

const { hosts, agents, history, t } = vi.hoisted(() => ({
  hosts: [
    { serverId: "windows", label: "Windows host" },
    { serverId: "linux", label: "Linux host" },
  ],
  agents: [
    { id: "same-id", serverId: "windows", title: "Windows conversation", cwd: "F:/example/workspace" },
    { id: "same-id", serverId: "linux", title: "Linux conversation", cwd: "/workspace" },
    { id: "archived", serverId: "linux", title: "Archived conversation", archivedAt: "2026-11-26" },
  ],
  history: vi.fn(),
  t: (key: string) => key,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t }) }));
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (component: unknown) => component,
}));
vi.mock("lucide-react-native", () => ({
  ChevronRight: () => null,
  RotateCw: () => null,
  Send: () => null,
  Server: () => null,
}));
vi.mock("@/contexts/toast-context", () => ({ useToast: () => ({}) }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({}),
  useHosts: () => hosts,
  useHostRuntimeConnectionStatus: () => "online",
}));
vi.mock("@/types/stream", () => ({ generateMessageId: () => "message-id" }));
vi.mock("@/hooks/use-agent-history", () => ({
  useAgentHistory: (options: unknown) => {
    history(options);
    return { agents, hostErrors: [] };
  },
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  FULL_SHEET_SNAP_POINTS: ["92%"],
  SheetHeaderIconButton: () => null,
  AdaptiveModalSheet: ({ header, children, footer, onBack }: AdaptiveModalSheetProps) => (
    <section>
      <h1>{header?.title}</h1>
      <button type="button" onClick={onBack}>
        Android Back
      </button>
      {children}
      {footer}
    </section>
  ),
}));

function MockButton({
  children,
  disabled,
  onPress,
}: {
  children: ReactNode;
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  );
}

vi.mock("@/components/ui/press-highlight", () => ({ PressHighlight: MockButton }));
vi.mock("@/components/ui/button", () => ({ Button: MockButton }));

afterEach(() => {
  cleanup();
  history.mockClear();
});

const file = {
  target: { cwd: "F:/example/workspace", path: "plugin.zip" },
  fileName: "plugin.zip",
  size: 4,
};

it("opens each host's conversations and clears the recipient when going back", () => {
  render(
    <ShareToConversationSheet visible sourceServerId="windows" file={file} onClose={vi.fn()} />,
  );

  expect(history).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  expect(screen.queryByText("Windows conversation")).toBeNull();
  expect(screen.queryByText("Linux conversation")).toBeNull();
  fireEvent.click(screen.getByText("Windows host"));
  expect(history).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: true, serverId: "windows" }),
  );
  expect(screen.getByText("Windows conversation")).toBeTruthy();
  expect(screen.queryByText("Linux conversation")).toBeNull();
  fireEvent.click(screen.getByText("Windows conversation"));
  expect((screen.getByText("fileShare.send") as HTMLButtonElement).disabled).toBe(false);

  fireEvent.click(screen.getByText("Android Back"));
  expect(screen.queryByText("Windows conversation")).toBeNull();
  expect(screen.queryByText("fileShare.send")).toBeNull();
  fireEvent.click(screen.getByText("Linux host"));
  expect(history).toHaveBeenLastCalledWith(
    expect.objectContaining({ enabled: true, serverId: "linux" }),
  );
  expect(screen.getByText("Linux conversation")).toBeTruthy();
  expect(screen.queryByText("Windows conversation")).toBeNull();
  expect(screen.queryByText("Archived conversation")).toBeNull();
  expect((screen.getByText("fileShare.send") as HTMLButtonElement).disabled).toBe(true);
});
