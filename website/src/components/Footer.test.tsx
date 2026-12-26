// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Footer } from "./Footer";

describe("Footer", () => {
  it("credits the maintainer and shows the current year and license underneath", () => {
    const html = renderToStaticMarkup(<Footer />);
    const document = new DOMParser().parseFromString(html, "text/html");

    const credit = document.querySelector("footer p");
    expect(credit?.textContent).toBe(
      "Paraglide JS is maintained by General Translation."
    );
    expect(credit?.nextElementSibling?.textContent).toBe(
      `(c) ${new Date().getFullYear()} MIT License`
    );
    const maintainerLink = credit?.querySelector("a");
    expect(maintainerLink?.textContent).toBe("General Translation");
    expect(maintainerLink?.getAttribute("href")).toBe(
      "https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=footer"
    );

    const kbLink = Array.from(document.querySelectorAll("footer a")).find(
      (link) => link.textContent?.trim() === "Knowledge Base"
    );
    expect(kbLink?.getAttribute("href")).toBe("/en/kb");
  });
});
