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
      new Response("Source: https://paraglidejs.com/basics\n\n# Basics\n", {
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
        "Source: https://paraglidejs.com/basics\n\n# Basics\n",
      );
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/basics.md`,
    );
  });

  it("falls back to formatted rawMarkdown if fetching the .md endpoint fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    render(
      <DocsPageActions
        pagePath="/basics"
        rawMarkdown={"---\ntitle: Basics\n---\n\n# Raw Basics\n\nSee [errors](./errors)."}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `Source: ${window.location.origin}/basics\n\n# Raw Basics\n\nSee [errors](${window.location.origin}/errors).\n`,
      );
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("copies localized markdown on non-English locales instead of fetching English .md", async () => {
    render(
      <DocsPageActions
        pagePath="/basics"
        locale="es"
        rawMarkdown={"---\ntitle: Fundamentos\n---\n\n# Fundamentos\n\nVer [errores](./errors)."}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy page" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `Source: ${window.location.origin}/es/basics\n\n# Fundamentos\n\nVer [errores](${window.location.origin}/errors).\n`,
      );
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("opens the menu with links for Markdown, LLMs.txt, LLMs full, Claude, and ChatGPT", () => {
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

    const llmsFull = screen.getByRole("menuitem", { name: /LLMs full/i });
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
