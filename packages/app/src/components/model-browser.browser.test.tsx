import { useEffect } from "react";
import { render } from "@testing-library/react";
import { page } from "vitest/browser";
import { expect, it, vi } from "vitest";
import { InlineHeaderView } from "@/components/adaptive-modal-sheet";
import { buildSelectorProvider } from "@/provider-selection/provider-selection";
import { ModelBrowser, useModelBrowser } from "./model-browser";

vi.mock("@/agent-profiles", () => ({ AgentProfileGlyph: () => null }));
vi.mock("@/components/provider-icons", () => ({ useProviderIcon: () => () => null }));

const providerId = "example-provider";
const selectedModel = "alpha/model-a";
const otherModel = "beta/model-d";
const providers = [
  buildSelectorProvider({
    provider: providerId,
    label: "Example Provider",
    enabled: true,
    status: "ready",
    models: [
      { id: selectedModel, label: "Model A" },
      { id: "alpha/model-b", label: "Model B" },
      { id: "alpha/model-c", label: "Model C" },
      { id: otherModel, label: "Model D" },
      { id: "auto/model-e", label: "Model E", metadata: { providerId: "Example Auto" } },
      { id: "model-f", label: "Model F" },
    ].map((model) => ({ ...model, provider: providerId })),
  }),
];

it("opens provider directories, retains model identity, and searches across directories", async () => {
  const onSelect = vi.fn();
  function Picker() {
    const state = useModelBrowser({
      providers,
      selectedProvider: providerId,
      selectedModel,
      isLoading: false,
      autoFocusSearch: false,
    });
    const { prepareToOpen } = state;
    useEffect(() => {
      prepareToOpen();
    }, [prepareToOpen]);
    return (
      <div
        data-testid="model-picker-preview"
        style={{
          background: "white",
          border: "1px solid #dddde3",
          borderRadius: 12,
          width: 520,
          height: 355,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <InlineHeaderView header={state.header} />
        <ModelBrowser state={state} onSelect={onSelect} scrolling="independent" />
      </div>
    );
  }

  const screen = render(<Picker />);
  try {
    const directory = page.getByTestId("model-provider-alpha");
    const selectedRow = page.getByTestId(`model-row-${providerId}-${selectedModel}`);
    const otherRow = page.getByTestId(`model-row-${providerId}-${otherModel}`);
    await expect.element(directory).toBeVisible();
    await expect.element(page.getByTestId("model-provider-Example Auto")).toBeVisible();
    await expect.element(page.getByTestId(`model-row-${providerId}-model-f`)).toBeVisible();
    await expect.element(selectedRow).not.toBeInTheDocument();

    await directory.click();
    await expect.element(selectedRow).toHaveAttribute("aria-selected", "true");
    await expect.element(otherRow).not.toBeInTheDocument();
    await selectedRow.click();
    expect(onSelect).toHaveBeenCalledWith(providerId, selectedModel);

    await page.getByTestId("sheet-header-back").click();
    await expect.element(directory).toBeVisible();
    await page.getByTestId("model-search-input").fill("model-d");
    await expect.element(directory).not.toBeInTheDocument();
    await otherRow.click();
    expect(onSelect).toHaveBeenCalledWith(providerId, otherModel);
  } finally {
    screen.unmount();
  }
});
