// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Footer } from "./Footer";
import { getLocale } from "../paraglide/runtime";
import { SUPPORTED_LOCALES } from "../i18n/config";

describe("Footer", () => {
  it("links the maintainer and MIT license in the same paragraph", () => {
    const html = renderToStaticMarkup(<Footer />);
    const document = new DOMParser().parseFromString(html, "text/html");

    const credit = document.querySelector("footer p");
    expect(credit?.textContent).toBe(
      "Paraglide JS is maintained by General Translation. MIT License."
    );
    const [maintainerLink, licenseLink] = document.querySelectorAll("footer p a");
    expect(maintainerLink?.textContent).toBe("General Translation");
    expect(maintainerLink?.getAttribute("href")).toBe(
      "https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=website&utm_content=footer"
    );
    expect(licenseLink?.textContent).toBe("MIT License.");
    expect(licenseLink?.getAttribute("href")).toBe(
      "https://github.com/generaltranslation/paraglide-js/blob/main/LICENSE"
    );

    const kbLink = Array.from(document.querySelectorAll("footer a")).find(
      (link) => link.textContent?.trim() === "Knowledge Base"
    );
    expect(kbLink?.getAttribute("href")).toBe("/en/kb");
  });

  it.each(SUPPORTED_LOCALES)("shows Paraglide social links in %s", (locale) => {
    const originalUrl = window.location.pathname + window.location.search;
    try {
      window.history.replaceState(null, "", `/${locale}`);
      expect(getLocale()).toBe(locale);
      const html = renderToStaticMarkup(<Footer />);
      const document = new DOMParser().parseFromString(html, "text/html");
      expect(document.querySelector("footer")?.textContent).not.toMatch(/\binlang\b/i);
      expect(document.querySelector('footer a[href^="https://inlang.com"]')).toBeNull();

      const links = Array.from(document.querySelectorAll("footer a")).filter(
        (link) => ["LinkedIn", "X"].includes(link.textContent?.trim() ?? "")
      );

      expect(
        links.map((link) => ({
          label: link.textContent?.trim(),
          href: link.getAttribute("href"),
          target: link.getAttribute("target"),
          rel: link.getAttribute("rel"),
        }))
      ).toEqual([
        {
          label: "LinkedIn",
          href: "https://www.linkedin.com/company/paraglidejs/",
          target: "_blank",
          rel: "noreferrer",
        },
        {
          label: "X",
          href: "https://x.com/paraglidejs",
          target: "_blank",
          rel: "noreferrer",
        },
      ]);
    } finally {
      window.history.replaceState(null, "", originalUrl);
    }
  });
});
