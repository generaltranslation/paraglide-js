import { ChangeDetectionStrategy, Component, DOCUMENT, inject } from '@angular/core';
import * as m from '../paraglide/messages.js';
import {
  getLocale,
  getTextDirection,
  locales,
  setLocale,
  type Locale,
} from '../paraglide/runtime.js';
import { markupSegments } from './markup';

@Component({
  selector: 'app-root',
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
  };
  protected readonly locales = locales;
  protected readonly locale = getLocale();
  protected readonly terms = markupSegments(m.terms.parts());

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
