import { For } from "solid-js";
import { ParaglideMessage } from "@inlang/paraglide-js-solid";
import { m } from "./paraglide/messages.js";
import { getLocale, locales, setLocale } from "./paraglide/runtime.js";

export default function App() {
  return (
    <main>
      <h1>{m.greeting({ name: "World" })}</h1>
      <nav aria-label={m.language_label()}>
        <For each={locales}>
          {(locale) => (
            <button
              type="button"
              aria-pressed={getLocale() === locale ? "true" : "false"}
              onClick={() => setLocale(locale)}
            >
              {locale.toUpperCase()}
            </button>
          )}
        </For>
      </nav>
      <p>
        <ParaglideMessage
          message={m.terms}
          markup={{
            link: (props) => <a href={props.options.to}>{props.children}</a>,
          }}
        />
      </p>
    </main>
  );
}
