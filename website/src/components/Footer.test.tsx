// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Footer } from "./Footer";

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
      "https://generaltranslation.com/?utm_source=paraglidejs&utm_medium=footer"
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
});
