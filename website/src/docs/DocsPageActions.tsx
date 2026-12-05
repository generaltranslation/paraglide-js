import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  withLocalePrefix,
  type SupportedLocale,
} from "../i18n/config";
import { m } from "../paraglide/messages";
import {
  listMarkdownPageSources,
  markdownPathForRoute,
  toAgentMarkdown,
} from "./agent-markdown";

const triggerClassName =
  "inline-flex cursor-pointer items-center whitespace-nowrap text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:text-slate-950 focus-visible:bg-slate-100 focus-visible:text-slate-950 focus-visible:outline-none motion-reduce:transition-none";

function MenuItem({
  icon,
  title,
  description,
  external,
  onSelect,
  href,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  external?: boolean;
  onSelect?: MouseEventHandler<HTMLElement>;
  href?: string;
}) {
  const className =
    "flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors duration-150 hover:bg-slate-100/80 focus-visible:bg-slate-100/80 focus-visible:outline-none motion-reduce:transition-none";
  const body = (
    <>
      <span
        aria-hidden="true"
        className="shrink-0 text-slate-500 [&_svg]:size-4.5"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="block text-sm font-medium leading-5 text-slate-900">
          {title}
        </span>
        <span className="block text-[13px] leading-snug text-slate-500">
          {description}
        </span>
      </span>
      {external && (
        <ExternalLinkIcon className="size-4 shrink-0 text-slate-500" />
      )}
    </>
  );

  return href ? (
    <a
      role="menuitem"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onSelect}
      className={className}
    >
      {body}
    </a>
  ) : (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className={className}
    >
      {body}
    </button>
  );
}

export function DocsPageActions({
  pagePath,
  rawMarkdown,
  locale = DEFAULT_LOCALE,
  align = "end",
  className,
}: {
  pagePath: string;
  rawMarkdown: string;
  locale?: SupportedLocale;
  align?: "end" | "responsive";
  className?: string;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const inFlightCopy = useRef<Promise<void> | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);
  const copyGenerationRef = useRef(0);
  const focusRafRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const markdownPath = markdownPathForRoute(pagePath);

  const cancelPendingFocus = () => {
    if (focusRafRef.current !== null) {
      window.cancelAnimationFrame(focusRafRef.current);
      focusRafRef.current = null;
    }
  };

  const closeMenu = ({ restoreFocus = false } = {}) => {
    cancelPendingFocus();
    const focusInsideMenu = Boolean(
      menuRef.current?.contains(document.activeElement),
    );
    setOpen(false);
    if (restoreFocus && focusInsideMenu) {
      toggleRef.current?.focus();
    }
  };

  useEffect(() => {
    copyGenerationRef.current += 1;
    inFlightCopy.current = null;
    cancelPendingFocus();
    setOpen(false);
    setCopying(false);
    setCopied(false);
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = null;
    }
  }, [pagePath, locale]);

  useEffect(() => {
    return () => {
      copyGenerationRef.current += 1;
      cancelPendingFocus();
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onDoc(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closeMenu();
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        const focusInside = Boolean(
          containerRef.current?.contains(document.activeElement),
        );
        cancelPendingFocus();
        setOpen(false);
        if (focusInside) {
          toggleRef.current?.focus();
        }
      }
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markdownUrl = () => `${window.location.origin}${markdownPath}`;
  const agentPrompt = () =>
    encodeURIComponent(
      `Read this documentation page and answer my questions about it: ${markdownUrl()}`,
    );

  const openExternal = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
    closeMenu({ restoreFocus: true });
  };

  const formatLocalMarkdown = () => {
    const origin = window.location.origin;
    const pageSource = listMarkdownPageSources().find(
      (entry) => entry.route === pagePath,
    );
    const sourceUrl =
      locale === DEFAULT_LOCALE
        ? `${origin}${pagePath === "/" ? "" : pagePath}`
        : `${origin}${withLocalePrefix(pagePath, locale)}`;
    const body = pageSource
      ? toAgentMarkdown(
          rawMarkdown,
          pageSource,
          origin,
          locale === DEFAULT_LOCALE ? undefined : { locale },
        )
      : rawMarkdown.trim();
    return `Source: ${sourceUrl}\n\n${body}\n`;
  };

  const loadDefaultLocaleMarkdown = async () => {
    try {
      const response = await fetch(markdownUrl());
      const contentType = response.headers.get("content-type") ?? "";
      if (response.ok && !contentType.includes("text/html")) {
        return await response.text();
      }
    } catch {
      // Fall back to formatting the loaded page markdown if fetching the .md endpoint fails.
    }
    return formatLocalMarkdown();
  };

  const copyMarkdown = async (generation: number) => {
    setCopying(true);
    try {
      // Non-English locales already have localized markdown in memory, whereas `.md` endpoints are English-only.
      if (locale !== DEFAULT_LOCALE) {
        await navigator.clipboard.writeText(formatLocalMarkdown());
      } else if (
        typeof ClipboardItem !== "undefined" &&
        typeof navigator.clipboard?.write === "function"
      ) {
        // Safari rejects clipboard writes issued after an await, so a ClipboardItem holding a pending blob keeps the write inside the user gesture.
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": loadDefaultLocaleMarkdown().then(
              (text) => new Blob([text], { type: "text/plain" }),
            ),
          }),
        ]);
      } else {
        const text = await loadDefaultLocaleMarkdown();
        if (copyGenerationRef.current !== generation) return;
        await navigator.clipboard.writeText(text);
      }
      if (copyGenerationRef.current === generation) {
        closeMenu({ restoreFocus: true });
      }
    } finally {
      if (copyGenerationRef.current === generation) {
        setCopying(false);
        inFlightCopy.current = null;
      }
    }
  };

  // A click during an in-flight copy shares its outcome instead of reporting "Copied" early.
  const handleCopy = () => {
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = null;
    }
    const generation = copyGenerationRef.current;
    const pending = (inFlightCopy.current ??= copyMarkdown(generation));
    pending.then(
      () => {
        if (copyGenerationRef.current !== generation) return;
        if (copyTimeoutRef.current !== null) {
          window.clearTimeout(copyTimeoutRef.current);
        }
        setCopied(true);
        copyTimeoutRef.current = window.setTimeout(() => {
          if (copyGenerationRef.current !== generation) return;
          setCopied(false);
          copyTimeoutRef.current = null;
        }, 1500);
      },
      (error) => {
        console.error("Failed to copy markdown:", error);
      },
    );
  };

  const handleContainerBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (
      open &&
      !containerRef.current?.contains(event.relatedTarget as Node | null)
    ) {
      closeMenu();
    }
  };

  const focusMenuItem = (target: "first" | "last") => {
    cancelPendingFocus();
    focusRafRef.current = window.requestAnimationFrame(() => {
      focusRafRef.current = null;
      const items = menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]',
      );
      if (!items || items.length === 0) return;
      const index = target === "first" ? 0 : items.length - 1;
      items[index]?.focus();
    });
  };

  const handleToggleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      focusMenuItem(event.key === "ArrowDown" ? "first" : "last");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) {
        closeMenu();
      } else {
        setOpen(true);
        focusMenuItem("first");
      }
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      items[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev =
        currentIndex === -1
          ? items.length - 1
          : (currentIndex - 1 + items.length) % items.length;
      items[prev]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const menuAlignClass =
    align === "responsive" ? "start-0 sm:start-auto sm:end-0" : "end-0";

  return (
    <div
      ref={containerRef}
      onBlur={handleContainerBlur}
      className={`relative inline-flex max-w-full shrink-0 ${className ?? ""}`}
    >
      <div className="inline-flex h-8 max-w-full items-stretch overflow-hidden rounded-md border border-slate-200 bg-white">
        <button
          type="button"
          onClick={handleCopy}
          aria-busy={copying}
          className={`${triggerClassName} min-w-0 gap-2 px-3 active:scale-[0.98]`}
        >
          {copied ? (
            <CheckIcon className="docs-pop size-3.5 shrink-0 text-[#3451b2]" />
          ) : copying ? (
            <LoaderIcon className="size-3.5 shrink-0 animate-spin" />
          ) : (
            <CopyIcon className="size-3.5 shrink-0" />
          )}
          <span className="truncate">
            {copied ? m.docs_actions_copied() : m.docs_copy_page()}
          </span>
        </button>
        <button
          ref={toggleRef}
          type="button"
          aria-label={m.docs_actions_more_aria()}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((prev) => !prev)}
          onKeyDown={handleToggleKeyDown}
          className={`${triggerClassName} w-8 shrink-0 justify-center border-s border-slate-200`}
        >
          <ChevronDownIcon
            className={`size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          onKeyDown={handleMenuKeyDown}
          className={`absolute top-full z-20 mt-2 w-[19.5rem] max-w-[calc(100vw-3rem)] rounded-md border border-slate-200 bg-white p-1.5 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)] ${menuAlignClass}`}
        >
          <MenuItem
            icon={<CopyIcon />}
            title={m.docs_copy_page()}
            description={m.docs_actions_copy_page_description()}
            onSelect={handleCopy}
          />
          <MenuItem
            icon={<DocumentTextIcon />}
            title={m.docs_actions_view_markdown()}
            description={m.docs_actions_view_markdown_description()}
            external
            href={markdownPath}
            onSelect={() => closeMenu({ restoreFocus: true })}
          />
          <MenuItem
            icon={<ListBulletIcon />}
            title="LLMs.txt"
            description={m.docs_actions_llms_txt_description()}
            external
            href="/llms.txt"
            onSelect={() => closeMenu({ restoreFocus: true })}
          />
          <MenuItem
            icon={<BookOpenIcon />}
            title={m.docs_actions_llms_full()}
            description={m.docs_actions_llms_full_description()}
            external
            href="/llms-full.txt"
            onSelect={() => closeMenu({ restoreFocus: true })}
          />
          <MenuItem
            icon={<ClaudeIcon />}
            title={m.docs_actions_open_claude()}
            description={m.docs_actions_open_claude_description()}
            external
            onSelect={() =>
              openExternal(`https://claude.ai/new?q=${agentPrompt()}`)
            }
          />
          <MenuItem
            icon={<OpenAiIcon />}
            title={m.docs_actions_open_chatgpt()}
            description={m.docs_actions_open_chatgpt_description()}
            external
            onSelect={() =>
              openExternal(`https://chatgpt.com/?q=${agentPrompt()}`)
            }
          />
        </div>
      )}
    </div>
  );
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function LoaderIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function ExternalLinkIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function DocumentTextIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.625 1.5c-1.036 0-1.875.84-1.875 1.875v17.25c0 1.035.84 1.875 1.875 1.875h12.75c1.035 0 1.875-.84 1.875-1.875V12.75A3.75 3.75 0 0 0 16.5 9h-1.875a1.875 1.875 0 0 1-1.875-1.875V5.25A3.75 3.75 0 0 0 9 1.5H5.625ZM7.5 15a.75.75 0 0 1 .75-.75h7.5a.75.75 0 0 1 0 1.5h-7.5A.75.75 0 0 1 7.5 15Zm.75 2.25a.75.75 0 0 0 0 1.5H12a.75.75 0 0 0 0-1.5H8.25Z"
      />
      <path d="M12.971 1.816A5.23 5.23 0 0 1 14.25 5.25v1.875c0 .207.168.375.375.375H16.5a5.23 5.23 0 0 1 3.434 1.279 9.768 9.768 0 0 0-6.963-6.963Z" />
    </svg>
  );
}

function ListBulletIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M2.625 6.75a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Zm4.875 0A.75.75 0 0 1 8.25 6h12a.75.75 0 0 1 0 1.5h-12a.75.75 0 0 1-.75-.75ZM2.625 12a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0ZM7.5 12a.75.75 0 0 1 .75-.75h12a.75.75 0 0 1 0 1.5h-12A.75.75 0 0 1 7.5 12Zm-4.875 5.25a1.125 1.125 0 1 1 2.25 0 1.125 1.125 0 0 1-2.25 0Zm4.875 0a.75.75 0 0 1 .75-.75h12a.75.75 0 0 1 0 1.5h-12a.75.75 0 0 1-.75-.75Z"
      />
    </svg>
  );
}

function BookOpenIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M11.25 4.533A9.707 9.707 0 0 0 6 3a9.735 9.735 0 0 0-3.25.555.75.75 0 0 0-.5.707v14.25a.75.75 0 0 0 1 .707A8.237 8.237 0 0 1 6 18.75c1.995 0 3.823.707 5.25 1.886V4.533ZM12.75 20.636A8.214 8.214 0 0 1 18 18.75c.966 0 1.89.166 2.75.47a.75.75 0 0 0 1-.708V4.262a.75.75 0 0 0-.5-.707A9.735 9.735 0 0 0 18 3a9.707 9.707 0 0 0-5.25 1.533v16.103Z" />
    </svg>
  );
}

function ClaudeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
    </svg>
  );
}

function OpenAiIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
    </svg>
  );
}
