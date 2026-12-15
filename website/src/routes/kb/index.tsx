import { Link, createFileRoute } from "@tanstack/react-router";
import { buildKbIndexHead, loadKbIndex } from "../../kb/data";
import { getLocale } from "../../paraglide/runtime";
import { m } from "../../paraglide/messages";
import {
  DEFAULT_LOCALE,
  INTL_LOCALE_MAP,
  isSupportedLocale,
  type SupportedLocale,
} from "../../i18n/config";

export const Route = createFileRoute("/kb/")({
  loader: () => loadKbIndex(getLocale()),
  head: ({ loaderData }) =>
    buildKbIndexHead(
      loaderData?.locale ?? DEFAULT_LOCALE,
      loaderData?.articles.length ?? 0,
    ),
  component: KbIndexPage,
});

function KbIndexPage() {
  const { articles, categories, locale } = Route.useLoaderData();
  const activeLocale = isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
  const categoriesBySlug = new Map(categories.map((c) => [c.slug, c]));

  return (
    <div className="bg-white text-slate-900">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="mb-4 text-4xl font-bold tracking-tight text-slate-900">
          {m.kb_heading()}
        </h1>
        <p className="mb-12 text-lg leading-8 text-slate-600">
          {m.kb_subtitle()}
        </p>

        {articles.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-sm text-slate-600">
            <p>{m.kb_empty_state()}</p>
            <Link
              to="/"
              className="mt-4 inline-block font-medium text-[#3451b2] hover:text-[#3a5ccc]"
            >
              {m.not_found_back_to_docs()}
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {articles.map((article) => {
              const cat = categoriesBySlug.get(article.category);
              const displayDate = article.updated ?? article.date;
              return (
                <Link
                  key={article.slug}
                  to="/kb/$slug"
                  params={{ slug: article.slug }}
                  className="-mx-6 block rounded-xl p-6 transition-colors hover:bg-slate-50"
                >
                  <article>
                    {cat ? (
                      <p className="text-xs font-medium uppercase tracking-wide text-[#3451b2]">
                        {cat.name}
                      </p>
                    ) : null}
                    <h2 className="mt-1 text-xl font-semibold text-slate-900">
                      {article.title}
                    </h2>
                    <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">
                      {article.summary || article.description}
                    </p>
                    {displayDate ? (
                      <p className="mt-3 text-xs text-slate-500">
                        <time dateTime={displayDate}>
                          {m.kb_last_updated({
                            date: formatDate(displayDate, activeLocale),
                          })}
                        </time>
                      </p>
                    ) : null}
                  </article>
                </Link>
              );
            })}
          </div>
        )}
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
