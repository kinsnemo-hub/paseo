import React, { useEffect } from "react";
import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { InlineHeaderView } from "@/components/adaptive-modal-sheet";
import { i18n } from "@/i18n/i18next";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { ModelBrowser, useModelBrowser } from "./model-browser";

vi.mock("@/agent-profiles", () => ({ AgentProfileGlyph: () => null }));

const providerId = "example-provider";
const modelId = "alpha/vendor/model-a";
const otherModelId = "beta/model-b";
const viewportStyle: React.CSSProperties = {
  width: 390,
  height: 550,
  display: "flex",
  flexDirection: "column",
};
const providers: ProviderSelectorProvider[] = [
  {
    id: providerId,
    label: "Example Provider",
    modelSelection: {
      kind: "models",
      rows: [
        { id: modelId, label: "Model A" },
        { id: otherModelId, label: "Model B" },
      ].map(({ id, label }) => ({
        favoriteKey: `${providerId}:${id}`,
        provider: providerId,
        providerLabel: "Example Provider",
        modelId: id,
        modelLabel: label,
        description: id,
      })),
    },
  },
];

it("expands groups inline and searches models in collapsed groups", () => {
  const onSelect = vi.fn();
  function Picker() {
    const state = useModelBrowser({
      providers,
      selectedProvider: providerId,
      selectedModel: modelId,
      isLoading: false,
      autoFocusSearch: false,
    });
    const { prepareToOpen } = state;
    useEffect(() => {
      prepareToOpen();
    }, [prepareToOpen]);
    return (
      <div style={viewportStyle}>
        <InlineHeaderView header={state.header} />
        <ModelBrowser state={state} onSelect={onSelect} scrolling="independent" />
      </div>
    );
  }

  void i18n;
  const screen = render(<Picker />);
  const group = screen.getByTestId("model-group-alpha");
  const selectedRow = `model-row-${providerId}-${modelId}`;
  expect(group.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByTestId(selectedRow)).toBeNull();

  fireEvent.click(group);
  expect(group.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByTestId(selectedRow).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByTestId("model-group-beta")).toBeTruthy();

  const search = screen.getByTestId("model-search-input");
  fireEvent.change(search, { target: { value: "model-b" } });
  expect(screen.queryByTestId("model-group-beta")).toBeNull();
  fireEvent.click(screen.getByTestId(`model-row-${providerId}-${otherModelId}`));
  expect(onSelect).toHaveBeenCalledWith(providerId, otherModelId);

  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByTestId(selectedRow)).toBeTruthy();
  fireEvent.click(screen.getByTestId("model-group-alpha"));
  expect(screen.queryByTestId(selectedRow)).toBeNull();
});
