import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import interFont from "inter-ui/variable/InterVariable.woff2?url";
import appCss from "../styles.css?url";
import { Header } from "../components/Header";
import { Footer } from "../components/Footer";
import { initAnalytics } from "../analytics";
import { getLocale } from "../paraglide/runtime";
import { m } from "../paraglide/messages";
import { DEFAULT_LOCALE, isSupportedLocale } from "../i18n/config";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Paraglide JS" },
      { name: "theme-color", content: "#ffffff" },
      { name: "robots", content: "index, follow" },
    ],
    links: [
      {
        rel: "preload",
        href: interFont,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: appCss },
      {
        rel: "icon",
        type: "image/png",
        href: "https://raw.githubusercontent.com/generaltranslation/paraglide-js/refs/heads/main/assets/paraglideNoBg.png",
      },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: NotFoundPage,
});

function RootDocument({ children }: { children: ReactNode }) {
  const currentLocale = getLocale();
  const activeLocale = isSupportedLocale(currentLocale)
    ? currentLocale
    : DEFAULT_LOCALE;

  useEffect(() => {
    initAnalytics().catch((error) =>
      console.error("Analytics failed to load", error),
    );
  }, []);

  return (
    <html lang={activeLocale} dir="ltr">
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
        <Scripts />
      </body>
    </html>
  );
}

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6">
      <div className="text-center">
        <p className="text-6xl font-semibold tracking-tight text-slate-900">
          404
        </p>
        <p className="mt-3 text-xl text-slate-600">{m.not_found_title()}</p>
        <Link
          className="mt-4 inline-block text-sm font-medium text-[#3451b2] transition-colors hover:text-[#3a5ccc]"
          to="/"
        >
          {m.not_found_back_to_docs()}
        </Link>
      </div>
    </div>
  );
}
