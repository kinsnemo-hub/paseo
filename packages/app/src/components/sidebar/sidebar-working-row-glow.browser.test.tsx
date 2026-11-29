import { render } from "@testing-library/react";
import { View } from "react-native";
import { expect, it } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { SidebarWorkingRowGlow } from "./sidebar-working-row-glow";

it("moves the glow over a working row and removes it when the row or panel stops", async () => {
  function renderRow(bucket: "running" | "done" | "needs_input", active = true) {
    return (
      <RetainedPanelActivity active={active}>
        <View style={{ width: 330, height: 44 }}>
          <SidebarWorkingRowGlow bucket={bucket} />
        </View>
      </RetainedPanelActivity>
    );
  }

  const row = render(renderRow("running"));
  const glow = row.getByTestId("sidebar-working-row-glow");
  expect(glow.getBoundingClientRect().width).toBe(330);
  expect(getComputedStyle(glow).pointerEvents).toBe("none");

  // The browser test harness stubs SVG, but uses the real motion and layout code.
  await expect.poll(() => glow.children.length).toBe(2);
  const left = () => glow.children[1].getBoundingClientRect().left;
  const before = left();
  await expect.poll(() => Math.abs(left() - before)).toBeGreaterThan(10);

  row.rerender(renderRow("running", false));
  expect(row.queryByTestId("sidebar-working-row-glow")).toBeNull();
  row.rerender(renderRow("needs_input"));
  expect(row.queryByTestId("sidebar-working-row-glow")).toBeNull();
  row.rerender(renderRow("done"));
  expect(row.queryByTestId("sidebar-working-row-glow")).toBeNull();
});
