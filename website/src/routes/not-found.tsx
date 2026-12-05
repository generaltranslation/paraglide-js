import { createFileRoute } from "@tanstack/react-router";
import { NotFoundPage } from "./__root";
import { m } from "../paraglide/messages";

export const Route = createFileRoute("/not-found")({
  head: () => ({
    meta: [
      { title: `${m.not_found_title()} | Paraglide JS` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: NotFoundPage,
});
