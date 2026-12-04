import { useEffect, useId, useState } from "react";
import data from "../../../benchmark/results/results.json";
import { MarkdownHtml } from "../docs/DocsPage";
import { m } from "../paraglide/messages";
import { getLocale } from "../paraglide/runtime";
import {
  DEFAULT_LOCALE,
  INTL_LOCALE_MAP,
  isSupportedLocale,
} from "../i18n/config";

const names: Record<string, string> = {
  paraglide: "Paraglide JS",
  "paraglide-per-locale": "Paraglide · per locale",
  "i18next-bundled": "i18next · bundled",
  "i18next-http-global": "i18next · HTTP catalog",
  "i18next-http-routes": "i18next · HTTP routes",
};
type Result = (typeof data.summary)[number];
type Metric = "ready" | "initialBytes" | "journeyBytes";
const number = (value: number) => value.toFixed(1);

export function BenchmarkExplorer() {
  const id = useId();
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  const [locales, setLocales] = useState(5);
  const [used, setUsed] = useState(50);
  const [total, setTotal] = useState(1000);
  const [metric, setMetric] = useState<Metric>("ready");

  const currentLocale = getLocale();
  const intlLocale =
    INTL_LOCALE_MAP[
      isSupportedLocale(currentLocale) ? currentLocale : DEFAULT_LOCALE
    ];

  const metrics: Record<
    Metric,
    {
      label: string;
      controlLabel: string;
      unit: string;
      value: (r: Result) => number;
    }
  > = {
    ready: {
      label: m.benchmark_metric_ready_label(),
      controlLabel: m.benchmark_metric_ready_control(),
      unit: "ms",
      value: (r) => r.steps.initial.readyMs.median,
    },
    initialBytes: {
      label: m.benchmark_metric_initial_bytes_label(),
      controlLabel: m.benchmark_metric_initial_bytes_control(),
      unit: "KiB",
      value: (r) => r.initialWire.median / 1024,
    },
    journeyBytes: {
      label: m.benchmark_metric_journey_bytes_label(),
      controlLabel: m.benchmark_metric_journey_bytes_control(),
      unit: "KiB",
      value: (r) => r.journeyWire.median / 1024,
    },
  };

  const steps = [
    ["initial", m.benchmark_step_initial()],
    ["navigate", m.benchmark_step_navigate()],
    ["switch-locale", m.benchmark_step_switch_locale()],
    ["revisit", m.benchmark_step_revisit()],
  ] as const;

  const rows = data.summary.filter(
    (r) => r.localeCount === locales && r.used === used && r.total === total,
  );
  const selected = metrics[metric];
  const max = Math.max(...rows.map(selected.value));

  return (
    <section
      aria-label={m.benchmark_explorer_aria()}
      className="my-6 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-6"
    >
      <p className="mb-4 text-sm text-slate-600">
        {m.benchmark_subtitle({ repeats: String(data.settings.repeats) })}
      </p>
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label
          className="flex flex-col justify-between text-sm font-medium"
          htmlFor={`${id}-locales`}
        >
          {m.benchmark_label_locales()}
          <select
            id={`${id}-locales`}
            aria-label={m.benchmark_label_locales()}
            disabled={!interactive}
            value={locales}
            onChange={(e) => setLocales(Number(e.target.value))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
          >
            {[2, 5, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col justify-between text-sm font-medium"
          htmlFor={`${id}-used`}
        >
          {m.benchmark_label_used()}
          <select
            id={`${id}-used`}
            aria-label={m.benchmark_label_used()}
            disabled={!interactive}
            value={used}
            onChange={(e) => setUsed(Number(e.target.value))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
          >
            {[50, 200].map((n) => (
              <option key={n} disabled={n === 200 && total === 200}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col justify-between text-sm font-medium"
          htmlFor={`${id}-total`}
        >
          {m.benchmark_label_total()}
          <select
            id={`${id}-total`}
            aria-label={m.benchmark_label_total()}
            disabled={!interactive}
            value={total}
            onChange={(e) => setTotal(Number(e.target.value))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
          >
            {[200, 1000, 4000].map((n) => (
              <option key={n} disabled={n === 200 && used === 200}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label
          className="flex flex-col justify-between text-sm font-medium"
          htmlFor={`${id}-metric`}
        >
          {m.benchmark_label_metric()}
          <select
            id={`${id}-metric`}
            aria-label={m.benchmark_label_metric()}
            disabled={!interactive}
            value={metric}
            onChange={(e) => setMetric(e.target.value as Metric)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-2"
          >
            {Object.entries(metrics).map(([key, metricEntry]) => (
              <option key={key} value={key}>
                {metricEntry.controlLabel}
              </option>
            ))}
          </select>
        </label>
      </div>
      <noscript>
        <p className="mb-3 text-sm text-slate-600">{m.benchmark_noscript()}</p>
      </noscript>
      <p role="status" className="mb-3 text-sm text-slate-600">
        {m.benchmark_status({
          locales: String(locales),
          used: String(used),
          total: total.toLocaleString(intlLocale),
        })}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="mb-3 text-left font-semibold">
            {selected.label} ({selected.unit})
          </caption>
          <thead>
            <tr>
              <th scope="col" className="pb-2">
                {m.benchmark_col_implementation()}
              </th>
              <th scope="col" className="pb-2 text-right">
                {m.benchmark_col_median({ unit: selected.unit })}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.variant} className="border-t border-slate-200">
                <th scope="row" className="w-2/3 py-3 pr-4 font-medium">
                  {names[r.variant]}
                  <div
                    aria-hidden="true"
                    className="mt-2 h-2 rounded bg-slate-200"
                  >
                    <div
                      className={`h-2 rounded ${r.variant.startsWith("paraglide") ? "bg-emerald-600" : "bg-blue-600"}`}
                      style={{ width: `${(selected.value(r) / max) * 100}%` }}
                    />
                  </div>
                </th>
                <td className="py-3 text-right tabular-nums">
                  {number(selected.value(r))}
                  {metric === "ready" && (
                    <span className="mt-1 block text-xs text-slate-500">
                      {m.benchmark_range({
                        min: number(r.steps.initial.readyMs.min),
                        max: number(r.steps.initial.readyMs.max),
                      })}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-slate-600">{m.benchmark_footnote()}</p>
      <details className="mt-5">
        <summary className="cursor-pointer text-sm font-medium">
          {m.benchmark_details_summary()}
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="mb-2 text-left">
              {m.benchmark_details_caption()}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="pr-3">
                  {m.benchmark_col_implementation()}
                </th>
                {steps.map(([key, label]) => (
                  <th scope="col" className="px-2 py-2 text-right" key={key}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr className="border-t border-slate-200" key={r.variant}>
                  <th scope="row" className="py-2 pr-3 font-medium">
                    {names[r.variant]}
                  </th>
                  {steps.map(([key]) => (
                    <td className="px-2 py-2 text-right tabular-nums" key={key}>
                      {number(r.steps[key].readyMs.median)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="mt-5 text-xs text-slate-600">
        <a href="#methodology" className="underline">
          {m.benchmark_methodology_link()}
        </a>
      </p>
    </section>
  );
}

const marker = /<div\s+data-benchmark-explorer(?:="")?\s*>\s*<\/div>/;
export function BenchmarkContent({ html }: { html: string }) {
  // Content and results are rendered on the server; hydration adds filtering.
  // Crawlers and browsers without JavaScript receive the same initial tables.
  const match = marker.exec(html);
  if (!match) return <MarkdownHtml html={html} />;
  return (
    <>
      <MarkdownHtml html={html.slice(0, match.index)} />
      <BenchmarkExplorer />
      <MarkdownHtml html={html.slice(match.index + match[0].length)} />
    </>
  );
}
