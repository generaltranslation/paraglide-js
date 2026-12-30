/**
 * Interactive features for markdown content
 * - Mermaid diagrams and copy buttons for code blocks
 */
import { m } from "../paraglide/messages";

const COPY_BUTTON_CLASS = "mwc-copy-button";

async function renderDiagram(pre: Element) {
  const { default: mermaid } = await import("mermaid");
  // Hydration or navigation may have replaced this block while loading Mermaid.
  if (!pre.isConnected) return;

  const diagram = document.createElement("div");
  diagram.textContent = pre.textContent;
  pre.replaceWith(diagram);
  mermaid.initialize({ startOnLoad: false });
  await mermaid.run({ nodes: [diagram] });
}

function enhanceCodeBlocks(root: Document | Element = document) {
  // Target all pre elements within marketplace-markdown that have code children
  const blocks = root.querySelectorAll(".marketplace-markdown pre:has(> code)");
  for (const pre of blocks) {
    if (pre.querySelector(`.${COPY_BUTTON_CLASS}`)) continue;
    if (pre.querySelector("code.language-mermaid")) {
      renderDiagram(pre).catch((error) =>
        console.error("Failed to render diagram", error),
      );
      continue;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = COPY_BUTTON_CLASS;
    button.textContent = m.code_copy();

    // Ensure pre has relative positioning for absolute button
    (pre as HTMLElement).style.position = "relative";
    pre.appendChild(button);
  }
}

function handleCopyClick(event: Event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const button = target.closest(`.${COPY_BUTTON_CLASS}`);
  if (!button) return;

  const pre = button.closest("pre");
  const code = pre?.querySelector("code")?.textContent ?? "";
  navigator.clipboard.writeText(code);

  const previous = button.textContent;
  button.textContent = m.docs_copied();
  window.setTimeout(() => {
    button.textContent = previous || m.code_copy();
  }, 1500);
}

declare global {
  interface Window {
    __inlangMarkdownInteractiveInitialized?: boolean;
  }
}

export function initMarkdownInteractive() {
  if (typeof window === "undefined") return;
  if (window.__inlangMarkdownInteractiveInitialized) return;
  window.__inlangMarkdownInteractiveInitialized = true;

  enhanceCodeBlocks();
  document.addEventListener("click", handleCopyClick);

  // Watch for new code blocks added to the DOM
  const observer = new MutationObserver(() => enhanceCodeBlocks());
  observer.observe(document.body, { childList: true, subtree: true });
}
