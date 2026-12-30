import { DISCORD_URL, GITHUB_REPOSITORY, LINKEDIN_URL, NPM_URL, X_URL } from "../site";
import { m } from "../paraglide/messages";
import { getLocale } from "../paraglide/runtime";
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  withLocalePrefix,
} from "../i18n/config";
import { LanguageSwitcher } from "./LanguageSwitcher";

const GENERAL_TRANSLATION_FOOTER_URL =
  "https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=website&utm_content=footer";

export function Footer() {
  const currentLocale = getLocale();
  const activeLocale = isSupportedLocale(currentLocale)
    ? currentLocale
    : DEFAULT_LOCALE;
  const maintainer = "General Translation";
  const [beforeMaintainer, afterMaintainer] = m
    .footer_maintained_by({ maintainer })
    .split(maintainer);

  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-10 text-sm text-slate-600 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div className="flex flex-col gap-1.5">
          <p>
            {beforeMaintainer}
            <a
              href={GENERAL_TRANSLATION_FOOTER_URL}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-slate-300 underline-offset-2 hover:text-slate-950"
            >
              {maintainer}
            </a>
            {afterMaintainer}{" "}
            <a
              href={`${GITHUB_REPOSITORY}/blob/main/LICENSE`}
              target="_blank"
              rel="noreferrer"
              className="whitespace-nowrap underline decoration-slate-300 underline-offset-2 hover:text-slate-950"
            >
              {m.footer_license()}
            </a>
          </p>
          <div>
            <a
              href={withLocalePrefix("/kb", activeLocale)}
              className="hover:text-slate-950"
            >
              {m.kb_heading()}
            </a>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <LanguageSwitcher dropdownPosition="above" align="start" />
          <a href={GITHUB_REPOSITORY} target="_blank" rel="noreferrer" className="hover:text-slate-950">
            GitHub
          </a>
          <a href={NPM_URL} target="_blank" rel="noreferrer" className="hover:text-slate-950">
            npm
          </a>
          <a href={DISCORD_URL} target="_blank" rel="noreferrer" className="hover:text-slate-950">
            Discord
          </a>
          <a href={LINKEDIN_URL} target="_blank" rel="noreferrer" className="hover:text-slate-950">
            LinkedIn
          </a>
          <a href={X_URL} target="_blank" rel="noreferrer" className="hover:text-slate-950">
            X
          </a>
        </div>
      </div>
    </footer>
  );
}
