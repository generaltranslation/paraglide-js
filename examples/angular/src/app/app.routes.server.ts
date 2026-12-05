import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    // Render per request: the language comes from each visitor's cookie or
    // Accept-Language header. Prerendering would freeze the base locale.
    path: '**',
    renderMode: RenderMode.Server,
  },
];
