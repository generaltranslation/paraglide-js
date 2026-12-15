// Virtual modules that only exist inside a Nuxt app. The real types come from
// the app's generated `.nuxt` types and the compiled `paraglide` directory.
declare module "#app" {
  export const defineNuxtPlugin: any;
  export const tryUseNuxtApp: any;
  export const useHead: any;
  export const useRequestURL: any;
  export const useRoute: any;
  export const useRouter: any;
  export const useRuntimeConfig: any;
}
declare module "#imports" {
  export const defineEventHandler: (handler: (event: any) => unknown) => any;
  export const getRequestURL: (event: any) => URL;
  export const sendWebResponse: (event: any, response: Response) => unknown;
  export const appendResponseHeader: (event: any, name: string, value: string) => void;
  export const setResponseHeader: (event: any, name: string, value: string) => void;
  export const useRuntimeConfig: (event?: any) => any;
}
declare module "#paraglide/runtime" {
  export const baseLocale: string;
  export const locales: readonly string[];
  export const getLocale: () => string;
  export const getLocaleForUrl: (url: string | URL) => string;
  export const getTextDirection: (locale?: string) => "ltr" | "rtl";
  export const deLocalizeUrl: (url: string | URL) => URL;
  export const localizeUrl: (url: string | URL, options?: { locale?: string }) => URL;
  export const isLocale: (value: unknown) => boolean;
  export const extractLocaleFromRequest: (request: Request) => string;
  export const overwriteServerAsyncLocalStorage: (value: unknown) => void;
}
declare module "#paraglide/server" {
  export const paraglideMiddleware: (
    request: Request,
    resolve: (args: { request: Request; locale: string }) => Response | Promise<Response>
  ) => Promise<Response>;
}
interface ImportMeta {
  readonly server: boolean;
  readonly client: boolean;
}
