import { afterEach, expect, test } from "vitest";
import { render } from "@solidjs/web";
import App from "./App.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  document.body.innerHTML = "";
  document.cookie = "PARAGLIDE_LOCALE=; Max-Age=0; Path=/";
});

function mount() {
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(() => <App />, root);
  return root;
}

test("renders the base locale with the translated link", () => {
  const root = mount();
  expect(root.querySelector("h1")?.textContent).toBe("Hello World!");
  const link = root.querySelector("p a");
  expect(link?.getAttribute("href")).toBe("/terms");
  expect(link?.textContent).toBe("terms of service");
});

test("renders the locale stored by setLocale()", () => {
  // setLocale("de") writes this cookie and reloads; the reloaded page renders German.
  document.cookie = "PARAGLIDE_LOCALE=de; Path=/";
  const root = mount();
  expect(root.querySelector("h1")?.textContent).toBe("Hallo World!");
  expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Sprache");
  expect(root.querySelector("p a")?.textContent).toBe("Nutzungsbedingungen");
  expect(root.querySelector('button[aria-pressed="true"]')?.textContent).toBe(
    "DE"
  );
});

test("clicking a language button stores that locale", () => {
  const root = mount();
  const de = [...root.querySelectorAll("nav button")].find(
    (button) => button.textContent === "DE"
  ) as HTMLButtonElement;
  // setLocale() then reloads the page, which jsdom doesn't implement and only logs.
  de.click();
  expect(document.cookie).toContain("PARAGLIDE_LOCALE=de");
});
