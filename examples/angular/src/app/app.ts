import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import {
  ParaglideChildren,
  ParaglideMarkup,
  ParaglideMessage,
} from '@inlang/paraglide-js-angular';
import * as m from '../paraglide/messages.js';
import {
  getLocale,
  getTextDirection,
  locales,
  setLocale,
  type Locale,
} from '../paraglide/runtime.js';

@Component({
  selector: 'app-root',
  imports: [ParaglideMessage, ParaglideMarkup, ParaglideChildren],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  // Expose only the messages this template uses. Assigning the whole `m`
  // namespace to a field would keep every message in the bundle.
  protected readonly messages = {
    greeting: m.greeting,
    current_locale: m.current_locale,
    language_label: m.language_label,
    intro: m.intro,
    terms: m.terms,
  };
  protected readonly locales = locales;
  protected readonly locale = getLocale();

  constructor() {
    // Runs during server rendering and in the browser, so the HTML
    // response already carries the right `lang` and `dir`.
    const document = inject(DOCUMENT);
    document.documentElement.lang = this.locale;
    document.documentElement.dir = getTextDirection(this.locale);
  }

  protected switchLocale(locale: Locale) {
    // Saves the choice in a cookie and reloads the page in the new language.
    setLocale(locale);
  }
}
