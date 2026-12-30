// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsPageActions } from "./DocsPageActions";

describe("DocsPageActions", () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const fetchMock = vi.fn<typeof globalThis.fetch>();
  const openMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    writeText.mockResolvedValue(undefined);
    fetchMock.mockResolvedValue(
      new Response("Source: https://paraglidejs.com/en/basics\n\n# Basics\n", {
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8" },
      }),
    );

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("open", openMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("renders a compact split button with the dropdown initially closed", () => {
    render(<DocsPageActions pagePath="/basics" rawMarkdown="# Basics" />);

    expect(screen.getByRole("button", { name: "Copy page" })).toBeTruthy();
    const toggle = screen.getByRole("button", {
      name: "More ways to use this page",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("copies fetched agent markdown on the default locale and shows Copied feedback", async () => {
    render(<DocsPageActions pagePath="/basics" rawMarkdown="# Raw Basics" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "Source: https://paraglidejs.com/en/basics\n\n# Basics\n",
      );
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/basics.md`,
    );
  });

  it("uses ClipboardItem and starts clipboard.write before the fetch resolves", async () => {
    let resolveFetch!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    let capturedBlobPromise: Promise<Blob> | undefined;
    class MockClipboardItem {
      items: Record<string, Promise<Blob> | Blob>;
      constructor(items: Record<string, Promise<Blob> | Blob>) {
        this.items = items;
      }
    }
    const write = vi.fn(async (items: MockClipboardItem[]) => {
      capturedBlobPromise = items[0]!.items["text/plain"] as Promise<Blob>;
      await capturedBlobPromise;
    });

    vi.stubGlobal("ClipboardItem", MockClipboardItem);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write, writeText },
    });

    render(<DocsPageActions pagePath="/basics" rawMarkdown="# Raw Basics" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    // Safari requires clipboard.write to start synchronously before awaiting fetch.
    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(capturedBlobPromise).toBeDefined();

    resolveFetch(
      new Response("Source: https://paraglidejs.com/en/basics\n\n# Basics\n", {
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8" },
      }),
    );

    const blob = await capturedBlobPromise!;
    const blobText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(blobText).toBe(
      "Source: https://paraglidejs.com/en/basics\n\n# Basics\n",
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    });
  });

  it("falls back to formatted rawMarkdown if fetching the .md endpoint fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    render(
      <DocsPageActions
        pagePath="/basics"
        rawMarkdown={
          "---\ntitle: Basics\n---\n\n# Raw Basics\n\nSee [errors](./errors)."
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `Source: ${window.location.origin}/en/basics\n\n# Raw Basics\n\nSee [errors](${window.location.origin}/en/errors).\n`,
      );
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("copies localized markdown with localized internal links on non-English locales", async () => {
    render(
      <DocsPageActions
        pagePath="/basics"
        locale="es"
        rawMarkdown={[
          "---",
          "title: Fundamentos",
          "---",
          "",
          "# Fundamentos",
          "",
          "Ver [errores](./errors#switching-locales), [variantes](/variants), [indice](/llms.txt), [ejemplo](../examples/react/src/main.tsx) y [MDN](https://developer.mozilla.org).",
          "![Diagrama](./assets/diagram.png)",
        ].join("\n")}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        [
          `Source: ${window.location.origin}/es/basics`,
          "",
          "# Fundamentos",
          "",
          `Ver [errores](${window.location.origin}/es/errors#switching-locales), [variantes](${window.location.origin}/es/variants), [indice](${window.location.origin}/llms.txt), [ejemplo](https://github.com/generaltranslation/paraglide-js/blob/main/examples/react/src/main.tsx) y [MDN](https://developer.mozilla.org).`,
          "![Diagrama](https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/docs/assets/diagram.png)",
          "",
        ].join("\n"),
      );
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("links to the localized Markdown file", () => {
    render(<DocsPageActions pagePath="/basics" locale="fr" rawMarkdown="# Bonjour" />);
    fireEvent.click(screen.getByRole("button", { name: "More ways to use this page" }));
    expect(screen.getByRole("menuitem", { name: /View as Markdown/i }).getAttribute("href"))
      .toBe("/fr/basics.md");
  });

  it("opens the menu with links for Markdown, LLMs.txt, the full documentation, Claude, and ChatGPT", () => {
    render(<DocsPageActions pagePath="/" rawMarkdown="# Paraglide JS" />);

    const toggle = screen.getByRole("button", {
      name: "More ways to use this page",
    });
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu")).toBeTruthy();

    const viewMarkdown = screen.getByRole("menuitem", {
      name: /View as Markdown/i,
    });
    expect(viewMarkdown.getAttribute("href")).toBe("/index.md");

    const llmsTxt = screen.getByRole("menuitem", { name: /LLMs\.txt/i });
    expect(llmsTxt.getAttribute("href")).toBe("/llms.txt");

    const llmsFull = screen.getByRole("menuitem", { name: /Full documentation/i });
    expect(llmsFull.getAttribute("href")).toBe("/llms-full.txt");

    fireEvent.click(screen.getByRole("menuitem", { name: /Open in Claude/i }));
    const expectedPrompt = encodeURIComponent(
      `Read this documentation page and answer my questions about it: ${window.location.origin}/index.md`,
    );
    expect(openMock).toHaveBeenCalledWith(
      `https://claude.ai/new?q=${expectedPrompt}`,
      "_blank",
      "noopener,noreferrer",
    );
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("menuitem", { name: /Open in ChatGPT/i }));
    expect(openMock).toHaveBeenCalledWith(
      `https://chatgpt.com/?q=${expectedPrompt}`,
      "_blank",
      "noopener,noreferrer",
    );
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("moves focus to the first menu item on Enter/Space and restores trigger focus after menu actions", async () => {
    render(<DocsPageActions pagePath="/basics" rawMarkdown="# Basics" />);

    const toggle = screen.getByRole("button", {
      name: "More ways to use this page",
    });
    toggle.focus();

    // Opening with Enter focuses the first menu item automatically.
    fireEvent.keyDown(toggle, { key: "Enter" });
    await waitFor(() => {
      const items = screen.getAllByRole("menuitem");
      expect(document.activeElement).toBe(items[0]);
    });

    // Activating the focused Copy page item closes the menu and restores trigger focus.
    fireEvent.click(screen.getByRole("menuitem", { name: /Copy page/i }));
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
      expect(document.activeElement).toBe(toggle);
    });

    // Opening with Space focuses the first item; activating Claude restores trigger focus.
    fireEvent.keyDown(toggle, { key: " " });
    await waitFor(() => {
      const items = screen.getAllByRole("menuitem");
      expect(document.activeElement).toBe(items[0]);
    });
    const claudeItem = screen.getByRole("menuitem", {
      name: /Open in Claude/i,
    });
    claudeItem.focus();
    fireEvent.click(claudeItem);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(toggle);

    // Activating a link menuitem also restores trigger focus.
    fireEvent.keyDown(toggle, { key: "Enter" });
    await waitFor(() => {
      expect(screen.getByRole("menu")).toBeTruthy();
    });
    const viewItem = screen.getByRole("menuitem", {
      name: /View as Markdown/i,
    });
    viewItem.focus();
    fireEvent.click(viewItem);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });

  it("ignores stale copy completion after navigating to another page", async () => {
    let resolveFetch!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const { rerender } = render(
      <DocsPageActions pagePath="/basics" rawMarkdown="# Basics" />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    // Navigate to another page before the previous fetch completes and open its menu.
    rerender(<DocsPageActions pagePath="/variants" rawMarkdown="# Variants" />);
    const toggle = screen.getByRole("button", {
      name: "More ways to use this page",
    });
    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeTruthy();

    resolveFetch(
      new Response("Source: https://paraglidejs.com/en/basics\n\n# Basics\n", {
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8" },
      }),
    );

    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy page" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
  });

  it("supports Escape, outside click, focus blur, arrow-key navigation, and page-change reset", () => {
    const { rerender } = render(
      <div>
        <DocsPageActions pagePath="/basics" rawMarkdown="# Basics" />
        <button type="button">Outside</button>
      </div>,
    );

    const toggle = screen.getByRole("button", {
      name: "More ways to use this page",
    });
    const outside = screen.getByRole("button", { name: "Outside" });

    fireEvent.click(toggle);
    const items = screen.getAllByRole("menuitem");
    items[0]!.focus();
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1]!, { key: "End" });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(items[items.length - 1]!, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.blur(toggle, { relatedTarget: outside });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.mouseDown(outside);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeTruthy();
    rerender(
      <div>
        <DocsPageActions pagePath="/variants" rawMarkdown="# Variants" />
        <button type="button">Outside</button>
      </div>,
    );
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
