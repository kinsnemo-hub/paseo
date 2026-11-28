import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { EnrichedMarkdownText } from "react-native-enriched-markdown";
import { page } from "vitest/browser";
import {
  AssistantFileLinkResolverProvider,
  useAssistantFileLinkActions,
} from "@/assistant-file-links";
import { markdownLinkSource } from "./source";
import { WEB_RENDERERS } from "./renderers.web";

const Link = WEB_RENDERERS.link;
const LINK_TEXT = "src/index.ts";

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: (serverId: string) => serverId === "local-test-host",
}));

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function anchorPropsFor(url: string) {
  return { href: url };
}

function renderAnchor(link: { url: string; sourceType?: "markdown" | "text" | "inline-code" }) {
  if (!Link) {
    throw new Error("Expected a web link renderer");
  }
  const anchorProps = anchorPropsFor(link.url);
  const client = new QueryClient();
  const { container } = render(
    <QueryClientProvider client={client}>
      <Link link={link} anchorProps={anchorProps}>
        {LINK_TEXT}
      </Link>
    </QueryClientProvider>,
  );
  const anchor = container.querySelector("a");
  if (!anchor) {
    throw new Error("Expected a rendered link");
  }
  return anchor;
}

it("marks a link it recognized from a path for selection copy", () => {
  const anchor = renderAnchor({ url: LINK_TEXT, sourceType: "text" });
  expect(anchor.getAttribute("href")).toBe(LINK_TEXT);
  expect(anchor.getAttribute("data-paseo-markdown-recognized-link")).toBe("true");
});

it("leaves an authored link wrapped", () => {
  const anchor = renderAnchor({ url: "https://example.test/doc", sourceType: "markdown" });
  expect(anchor.hasAttribute("data-paseo-markdown-recognized-link")).toBe(false);
});

function WindowsFileLink() {
  const actions = useAssistantFileLinkActions();
  return (
    <EnrichedMarkdownText
      markdown="[AGENTS.md](F:/example/shared/AGENTS.md%3A40)"
      md4cFlags={{ latexMath: false }}
      renderers={WEB_RENDERERS}
      onLinkPress={({ url, sourceType }) =>
        actions.open(markdownLinkSource(url, sourceType), "preferred")
      }
    />
  );
}

it("previews a Windows path with a line number and reveals the file on the local host", async () => {
  const openPreview = vi.fn();
  const openTarget = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("paseoDesktop", {
    editor: {
      listTargets: async () => [{ id: "explorer", kind: "file-manager", label: "Explorer" }],
      openTarget,
    },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AssistantFileLinkResolverProvider
        serverId="local-test-host"
        workspaceRoot="F:/example/project"
        onOpenWorkspaceFile={openPreview}
      >
        <WindowsFileLink />
      </AssistantFileLinkResolverProvider>
    </QueryClientProvider>,
  );
  const link = page.getByRole("link", { name: "AGENTS.md" });
  await link.click();
  await expect
    .poll(() => openPreview.mock.calls[0])
    .toMatchObject([{ path: "F:/example/shared/AGENTS.md", lineStart: 40 }, "preferred"]);
  await link.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Reveal in Explorer" }).click();
  await expect
    .poll(() => openTarget.mock.calls[0])
    .toEqual([
      {
        editorId: "explorer",
        workspacePath: "F:/example/project",
        filePath: "F:/example/shared/AGENTS.md",
      },
    ]);
});
