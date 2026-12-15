import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { buildKbArticleHead, loadKbArticle } from "../../kb/data";
import { initMarkdownInteractive } from "../../components/markdown-interactive";
import { getLocale } from "../../paraglide/runtime";
import { m } from "../../paraglide/messages";
import {
  DEFAULT_LOCALE,
  INTL_LOCALE_MAP,
  isSupportedLocale,
  type SupportedLocale,
} from "../../i18n/config";

export const Route = createFileRoute("/kb/$slug")({
  loader: async ({ params }) => loadKbArticle(params.slug, getLocale()),
  head: ({ loaderData }) => buildKbArticleHead(loaderData),
  component: KbArticlePage,
});

function KbArticlePage() {
  const article = Route.useLoaderData();
  const activeLocale = isSupportedLocale(article.locale)
    ? article.locale
    : DEFAULT_LOCALE;
  const [copied, setCopied] = useState(false);
  const displayDate = article.updated ?? article.date;

  useEffect(() => {
    initMarkdownInteractive();
  }, []);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error("Failed to copy URL:", error);
    }
  };

  return (
    <div className="bg-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-6 py-12">
          <nav
            aria-label={m.blog_breadcrumb_aria()}
            className="mb-6 flex flex-wrap items-center gap-2 text-sm text-slate-500"
          >
            <Link
              to="/"
              className="transition-colors hover:text-slate-700"
            >
              {m.kb_docs_link()}
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              to="/kb"
              className="transition-colors hover:text-slate-700"
            >
              {m.kb_heading()}
            </Link>
            {article.categoryInfo ? (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-slate-700">
                  {article.categoryInfo.name}
                </span>
              </>
            ) : null}
          </nav>

          <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            {article.title}
          </h1>

          {article.summary ? (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#3451b2]">
                {m.kb_summary_label()}
              </p>
              <p className="mt-2 text-base leading-7 text-slate-800">
                {article.summary}
              </p>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 text-sm text-slate-500">
            <div className="flex items-center gap-4">
              <span>
                {m.blog_min_read({ minutes: String(article.readingTime) })}
              </span>
              <button
                type="button"
                onClick={copyUrl}
                className="text-[#3451b2] transition-colors hover:text-[#3a5ccc]"
              >
                {copied ? m.blog_copied() : m.blog_copy_url()}
              </button>
            </div>
            {displayDate ? (
              <time dateTime={displayDate}>
                {m.kb_last_updated({
                  date: formatDate(displayDate, activeLocale),
                })}
              </time>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-6 py-12">
        <article
          className="marketplace-markdown [&>h1:first-child]:hidden"
          dangerouslySetInnerHTML={{ __html: article.html }}
        />

        {article.relatedArticles.length > 0 ? (
          <section className="mt-12 border-t border-slate-200 pt-8">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              {m.kb_related_heading()}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {article.relatedArticles.map((related) => (
                <Link
                  key={related.slug}
                  to="/kb/$slug"
                  params={{ slug: related.slug }}
                  className="block rounded-lg border border-slate-200 p-4 transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  <p className="font-medium text-slate-900">{related.title}</p>
                  {related.summary ? (
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {related.summary}
                    </p>
                  ) : null}
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function formatDate(dateString: string, locale: SupportedLocale) {
  try {
    return new Date(dateString).toLocaleDateString(INTL_LOCALE_MAP[locale], {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return dateString;
  }
}
