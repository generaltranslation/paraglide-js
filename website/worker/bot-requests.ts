// Turns page requests from search and AI bots into PostHog `$http_log` events.
//
// The event mirrors what generaltranslation.com's Vercel log drain sends (the
// "Site request logs — Vercel" source webhook in PostHog, tracking_source
// `vercel_site_drain`), so the same insights work for both sites. Keep the bot
// list and the path rules in sync with that webhook.

export const TRACKING_SOURCE = "cloudflare_paraglide_worker";
export const PRODUCTION_HOST = "paraglidejs.com";
// Requests with this user agent are logged with `is_tracking_test: true`, so the
// pipeline can be checked with curl without counting as a bot.
const TRACKING_TEST_AGENT = "GT-Site-Tracking-Check";

type BotCategory =
  | "ai_assistant"
  | "ai_search"
  | "ai_training"
  | "ai_agent"
  | "search"
  | "other_bot";

const BOTS: Record<string, [name: string, category: BotCategory]> = {
  "oai-searchbot": ["OAI-SearchBot", "ai_search"],
  "chatgpt-user": ["ChatGPT-User", "ai_assistant"],
  "oai-operator": ["OAI-Operator", "ai_agent"],
  gptbot: ["GPTBot", "ai_training"],
  "claude-searchbot": ["Claude-SearchBot", "ai_search"],
  "claude-user": ["Claude-User", "ai_assistant"],
  claudebot: ["ClaudeBot", "ai_training"],
  "perplexity-user": ["Perplexity-User", "ai_assistant"],
  perplexitybot: ["PerplexityBot", "ai_search"],
  duckassistbot: ["DuckAssistBot", "ai_assistant"],
  "mistralai-user": ["MistralAI-User", "ai_assistant"],
  "meta-externalfetcher": ["meta-externalfetcher", "ai_assistant"],
  gemini: ["Gemini", "ai_agent"],
  "google-extended": ["Google-Extended", "ai_training"],
  "meta-externalagent": ["meta-externalagent", "ai_training"],
  bytespider: ["Bytespider", "ai_training"],
  ccbot: ["CCBot", "ai_training"],
  amazonbot: ["Amazonbot", "ai_training"],
  applebot: ["Applebot", "search"],
  googlebot: ["Googlebot", "search"],
  bingbot: ["bingbot", "search"],
};

const botTokens = Object.keys(BOTS).join("|");
const botPattern = new RegExp(`(${botTokens})`);
const botHint = new RegExp(`bot|crawl|spider|${botTokens}`);

/** Returns the bot's name and category, or undefined for anything that isn't a bot. */
export function classifyBot(
  userAgent: string
): { name: string; category: BotCategory } | undefined {
  const ua = userAgent.toLowerCase();
  if (!botHint.test(ua)) return undefined;
  const token = ua.match(botPattern)?.[1];
  const bot = token ? BOTS[token] : undefined;
  return bot
    ? { name: bot[0], category: bot[1] }
    : { name: "other", category: "other_bot" };
}

/** Pages, their `.md` copies, robots.txt and llms*.txt. Scripts, styles and images are skipped. */
export function isTrackedPath(pathname: string): boolean {
  if (/^\/(assets|ingest)(\/|$)/.test(pathname)) return false;
  const last = pathname.slice(pathname.lastIndexOf("/") + 1).toLowerCase();
  if (!last.includes(".")) return true;
  return (
    /\.(html?|mdx?)$/.test(last) || /^(robots|llms(-[a-z]+)?)\.txt$/.test(last)
  );
}

function siteSection(pathname: string) {
  if (/^\/blog(\/|$)/.test(pathname)) return "blog";
  if (/^\/(robots|llms(-[a-z]+)?)\.txt$/i.test(pathname)) return "other";
  // Every other page on paraglidejs.com, including `/`, is documentation.
  return "docs";
}

async function distinctId(host: string, userAgent: string) {
  // One ID per bot user agent. No IP, so nothing identifies a person.
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${host}:${userAgent}`)
  );
  const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return `http_log_${base64.replace(/[^A-Za-z0-9]/g, "").slice(0, 22)}`;
}

export type HttpLogEvent = {
  api_key: string;
  event: "$http_log";
  uuid: string;
  distinct_id: string;
  timestamp: string;
  properties: Record<string, unknown>;
};

/**
 * Builds the `$http_log` event for a bot's request, or returns undefined when
 * the request isn't from a bot, isn't a page, or isn't on the production host.
 */
export async function botRequestEvent(
  request: Request,
  status: number,
  apiKey: string,
  now = new Date()
): Promise<HttpLogEvent | undefined> {
  if (request.method !== "GET" && request.method !== "HEAD") return undefined;
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  if (host !== PRODUCTION_HOST || !isTrackedPath(url.pathname))
    return undefined;

  const userAgent = request.headers.get("user-agent") ?? "";
  const isTest = userAgent.includes(TRACKING_TEST_AGENT);
  const bot = classifyBot(userAgent);
  if (!bot && !isTest) return undefined;

  const requestId = request.headers.get("cf-ray") ?? crypto.randomUUID();
  return {
    api_key: apiKey,
    event: "$http_log",
    uuid: crypto.randomUUID(),
    distinct_id: await distinctId(host, userAgent),
    timestamp: now.toISOString(),
    properties: {
      $process_person_profile: false,
      $geoip_disable: true,
      // Query strings are dropped, as in the Vercel drain.
      $current_url: `https://${host}${url.pathname}`,
      $host: host,
      $pathname: url.pathname,
      $raw_user_agent: userAgent,
      method: request.method,
      status_code: status,
      request_id: requestId,
      tracking_source: TRACKING_SOURCE,
      is_tracking_test: isTest,
      site_section: siteSection(url.pathname),
      bot_name: bot?.name ?? "tracking_test",
      bot_category: bot?.category ?? "tracking_test",
    },
  };
}

export async function sendToPostHog(
  event: HttpLogEvent,
  fetcher: typeof fetch = fetch
): Promise<void> {
  try {
    const response = await fetcher("https://us.i.posthog.com/i/v0/e/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
    });
    if (!response.ok) {
      console.error(`PostHog rejected $http_log: ${response.status}`);
    }
  } catch (error) {
    console.error("Could not send $http_log to PostHog", error);
  }
}
