import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastViewport, useToastHost, type ToastApi } from "@/components/toast-host";
import { TimelineSyncStatus } from "@/timeline/sync-status";
import { OfflineHostIndicator } from "@/components/hosts/offline-host-indicator";
import type { HostConnectionFailure } from "@/runtime/host-runtime";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@/i18n/i18next";

const connection = vi.hoisted(() => ({
  failure: null as HostConnectionFailure | null,
  online: false,
  retry: vi.fn(),
}));
const reconnecting = { status: "reconnecting" } as const;
const synchronized = { status: "idle" } as const;
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ retryHostConnection: connection.retry }),
  useHostRuntimeConnectionFailure: () => connection.failure,
  useHostRuntimeIsConnected: (serverId: string) => connection.online || serverId === "srv-online",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.useRealTimers();
  connection.failure = null;
  connection.online = false;
  connection.retry.mockClear();
});

function mountToastHost(): ToastApi {
  let api: ToastApi | null = null;
  function Host() {
    const host = useToastHost();
    api = host.api;
    return <ToastViewport toast={host.toast} onDismiss={host.dismiss} placement="sidebar" />;
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <SafeAreaProvider>
        <Host />
      </SafeAreaProvider>,
    ),
  );
  if (!api) throw new Error("The toast host did not render");
  return api;
}

function shownMessage(): string | null {
  return document.querySelector('[data-testid="app-toast-message"]')?.textContent ?? null;
}

describe("ToastViewport", () => {
  it("keeps a new toast when the toast it replaced times out before the next render", () => {
    vi.useFakeTimers();
    const toast = mountToastHost();
    act(() => {
      toast.show("Installed review");
    });
    act(() => {
      vi.advanceTimersByTime(2199);
    });

    // The new toast is in state, but React has not rendered it, so the old toast's timer is
    // still scheduled when it expires.
    act(() => {
      toast.show("Reloaded review");
      vi.advanceTimersByTime(1);
    });

    expect(shownMessage()).toBe("Reloaded review");
    act(() => {
      vi.advanceTimersByTime(2199);
    });
    expect(shownMessage()).toBe("Reloaded review");
  });

  it("replaces the reconnecting spinner with a retry for the affected host", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const onDismiss = vi.fn();
    const render = (sync: typeof reconnecting | typeof synchronized) => {
      act(() =>
        root?.render(
          <I18nextProvider i18n={i18n}>
            <SafeAreaProvider>
              <TimelineSyncStatus
                serverId="srv-offline"
                sync={sync}
                toast={null}
                onDismiss={onDismiss}
              />
              <OfflineHostIndicator serverId="srv-offline" />
              <OfflineHostIndicator serverId="srv-online" />
            </SafeAreaProvider>
          </I18nextProvider>,
        ),
      );
    };

    render(reconnecting);
    expect(container.querySelector('[data-testid="agent-reconnecting-toast"]')).not.toBeNull();
    connection.failure = "hostUnreachable";
    render(reconnecting);
    const offlineToast = container.querySelector('[data-testid="agent-host-unreachable-toast"]');
    expect(offlineToast?.textContent).toContain("Unable to connect to host");
    expect(container.querySelectorAll('[data-testid="offline-host-indicator"]')).toHaveLength(1);
    const retryButton = offlineToast?.querySelector<HTMLElement>('[role="button"], button');
    expect(retryButton).toBeDefined();
    act(() => retryButton?.click());
    expect(connection.retry).toHaveBeenCalledWith("srv-offline");

    connection.failure = null;
    connection.online = true;
    render(synchronized);
    await expect
      .poll(() => container?.querySelector('[data-testid="agent-host-unreachable-toast"]'))
      .toBeNull();
    expect(container.querySelector('[data-testid="offline-host-indicator"]')).toBeNull();
  });
});
