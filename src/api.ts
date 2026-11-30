// The calls to Datacircle's open API: https://api.datacircle.dev/v1 (its spec: https://api.datacircle.dev/v1/openapi.json).
// No key and no account. A failed call throws a DatacircleError in the API's own words.

/** The API's address. */
export const BASE_URL = "https://api.datacircle.dev/v1";

/** This package's version, sent in each call's User-Agent. */
export const VERSION = "0.1.0";

type Answer = Record<string, unknown>;
type Query = Record<string, string | number | undefined>;

// A 429 is waited for once when its Retry-After fits in this, so a build never hangs on the limit.
const LONGEST_WAIT_S = 30;
// Each call's own bound, so a slow answer fails in words.
const CALL_TIMEOUT_MS = 20_000;

/** A failed call: the API's words, and its HTTP status (0 when the API never answered). */
export class DatacircleError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "DatacircleError";
  }
}

/** Calls one path of the API and gives its JSON. */
export async function get(path: string, query: Query = {}): Promise<unknown> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const search = params.toString();
  const url = BASE_URL + path + (search !== "" ? `?${search}` : "");
  const headers = { Accept: "application/json", "User-Agent": `datacircle-astro-loader/${VERSION}` };
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, { headers, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
      text = await response.text();
    } catch (error) {
      throw new DatacircleError(0, `datacircle: ${(error as Error).message}`);
    }
    if (response.status === 429 && attempt === 0) {
      const wait = Number.parseInt(response.headers.get("Retry-After") ?? "", 10);
      if (wait >= 1 && wait <= LONGEST_WAIT_S) {
        await new Promise((resolve) => setTimeout(resolve, wait * 1000));
        continue;
      }
    }
    if (response.status >= 400 && response.status < 500) {
      let message = `${response.status} ${response.statusText}`.trim();
      try {
        const body = JSON.parse(text) as { error?: unknown };
        if (typeof body.error === "string" && body.error !== "") message = body.error;
      } catch {
        // Not JSON: the status is the message.
      }
      if (response.status === 429) message += " (Datacircle's API takes 60 calls a minute from one address)";
      throw new DatacircleError(response.status, `datacircle: ${message}`);
    }
    if (!response.ok) {
      throw new DatacircleError(response.status, `datacircle: ${response.status} ${response.statusText}`.trim());
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new DatacircleError(response.status, "datacircle: the answer is no JSON");
    }
  }
}

/** The objects of a list, anything else left out. */
export function objects(value: unknown): Answer[] {
  return Array.isArray(value)
    ? value.filter((item): item is Answer => typeof item === "object" && item !== null && !Array.isArray(item))
    : [];
}

/** An object, or an empty one. */
export function object(value: unknown): Answer {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Answer) : {};
}

type Kind = "string" | "number" | "strings";

/** The keys kept of an item, each only when its value is of its kind: a null or a missing value is left out. */
function pick(item: Answer, kinds: Record<string, Kind>): Answer {
  const kept: Answer = {};
  for (const [key, kind] of Object.entries(kinds)) {
    const value = item[key];
    const fits =
      kind === "strings"
        ? Array.isArray(value) && value.every((entry) => typeof entry === "string")
        : typeof value === kind && (kind !== "number" || Number.isFinite(value));
    if (fits) kept[key] = value;
  }
  return kept;
}

// A plan holds about 90 keys (its terms of use, its aggregators...): these choose a plan, the rest is on its page.
const PLAN_KINDS: Record<string, Kind> = {
  api: "string",
  rank: "number",
  provider: "string",
  plan: "string",
  score: "number",
  perThousand: "number",
  notFoundPerThousand: "number",
  billing: "string",
  pay: "number",
  currency: "string",
  units: "number",
  unit: "string",
  strengths: "strings",
  latencyMs: "number",
  page: "string",
  pricingPage: "string",
  docs: "string",
};

/** A plan's main keys, its API's slug beside them when known. */
export function briefPlan(plan: Answer, apiSlug?: string): Answer {
  const kept = pick(plan, PLAN_KINDS);
  if (apiSlug) kept.apiSlug = apiSlug;
  if (!Array.isArray(kept.strengths)) kept.strengths = [];
  return kept;
}

/** An API as /apis gives it. */
export function briefApi(api: Answer): Answer {
  const kept = pick(api, { api: "string", slug: "string", plans: "number", providers: "number", sheetPage: "string", bestPage: "string" });
  const best = object(api.best);
  if (typeof best.provider === "string" && typeof best.plan === "string") {
    kept.best = pick(best, { provider: "string", plan: "string", score: "number", perThousand: "number" });
  }
  return kept;
}

/** A provider as /providers/{slug} gives it, each plan cut to its main keys. */
export function briefProvider(provider: Answer): Answer {
  const kept = pick(provider, { provider: "string", slug: "string", website: "string" });
  kept.apis = objects(provider.apis).map((api) => {
    const slug = typeof api.slug === "string" ? api.slug : undefined;
    return {
      ...pick(api, { api: "string", slug: "string", rank: "number", sheetPage: "string", bestPage: "string" }),
      plans: objects(api.plans).map((plan) => briefPlan(plan, slug)),
    };
  });
  return kept;
}

/** The API's rule for a slug: the name in lowercase letters and digits, the rest a hyphen. */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** One API's slug or name, a path segment of /apis/{slug}/best. */
export function apiPath(api: string): string {
  return `/apis/${encodeURIComponent(api.trim())}/best`;
}

/** One provider's slug or name, a path of /providers/{slug}. */
export function providerPath(provider: string): string {
  return `/providers/${encodeURIComponent(provider.trim())}`;
}
