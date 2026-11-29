import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@/i18n/i18next";
import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { SidebarHostGroupHeader } from "./sidebar-host-group-header";
import type { SidebarHostGroup } from "./sidebar-projection";

const runtime = vi.hoisted(() => ({
  snapshot: null as Pick<HostRuntimeSnapshot, "connectionStatus" | "activeConnection"> | null,
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => runtime.snapshot,
  useHostRuntimeConnectionStatus: () => runtime.snapshot?.connectionStatus ?? "idle",
}));

const group: SidebarHostGroup = {
  key: "host:workstation",
  host: {
    serverId: "workstation",
    label: "Workstation",
    connections: [
      {
        id: "private-relay",
        type: "relay",
        relayEndpoint: "relay.example.test:443",
        daemonPublicKeyB64: "test-key",
      },
    ],
    preferredConnectionId: "private-relay",
  },
  collapsed: false,
  projects: [],
};

it("shows the active LAN or relay route separately from a configured relay", () => {
  const onToggle = vi.fn();
  function header() {
    return (
      <I18nextProvider i18n={i18n}>
        <SidebarHostGroupHeader group={group} onToggle={onToggle} />
      </I18nextProvider>
    );
  }

  runtime.snapshot = {
    connectionStatus: "online",
    activeConnection: { type: "directTcp", display: "LAN", endpoint: "10.240.0.12:6767" },
  };
  const screen = render(header());
  const route = screen.getByTestId("sidebar-host-connection");
  expect(route.textContent).toBe("LAN direct · Configured: Custom relay · relay.example.test:443");
  fireEvent.click(screen.getByRole("button", { name: /Workstation/ }));
  expect(onToggle).toHaveBeenCalledWith(group.key);

  runtime.snapshot = {
    connectionStatus: "online",
    activeConnection: { type: "relay", display: "relay", endpoint: "relay.paseo.sh:443" },
  };
  screen.rerender(header());
  expect(route.textContent).toBe("Official relay · relay.paseo.sh:443");

  runtime.snapshot = {
    connectionStatus: "online",
    activeConnection: { type: "relay", display: "relay", endpoint: "relay.example.test:443" },
  };
  screen.rerender(header());
  expect(route.textContent).toBe("Custom relay · relay.example.test:443");

  runtime.snapshot.connectionStatus = "offline";
  screen.rerender(header());
  expect(route.textContent).toBe("Offline · Configured: Custom relay · relay.example.test:443");
});
