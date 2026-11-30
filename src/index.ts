// Astro content loaders for Datacircle's open API (https://api.datacircle.dev/v1): every GTM API, who is best for each, plan
// search and a provider's plans. Build-time loaders fill content collections when the site builds (defineCollection); live loaders
// call the API on each request of a server-rendered page (defineLiveCollection). No key and no account.

import type { LiveLoader, Loader, LoaderContext } from "astro/loaders";

import { apiPath, briefApi, briefPlan, briefProvider, DatacircleError, get, object, objects, providerPath, slugify } from "./api.js";
import {
  apiSchema,
  type DatacircleApi,
  type DatacirclePlan,
  type DatacircleProvider,
  planSchema,
  providerSchema,
} from "./schemas.js";

export { BASE_URL, DatacircleError } from "./api.js";
export { apiSchema, planSchema, providerSchema } from "./schemas.js";
export type { DatacircleApi, DatacirclePlan, DatacircleProvider } from "./schemas.js";

type Answer = Record<string, unknown>;
type Sort = "score" | "provider" | "price";

// /plans gives 50 plans a call at most: a longer list is called page after page.
const PAGE = 50;
const MOST_PLANS = 1000;

export interface ApisOptions {
  /** Words of the API's name or slug, like "email" or "linkedin profile": only the APIs whose name or slug holds every word. */
  query?: string;
}

export interface BestPlansOptions {
  /** One API's slug or name, like "email-finder" or "Employee email", or a list of them. */
  api: string | string[];
  /** How many plans of each API, 1 to 50. 10 when left out. */
  limit?: number;
}

export interface PlansOptions {
  /** Only this API's plans: its slug or name, like "email-finder" or "Employee email". Every API's when left out. */
  api?: string;
  /** Words that must all appear in the provider's or plan's name, like "bright data". */
  query?: string;
  /** "score", the default: best first, as on datacircle.dev. "provider": A to Z. "price": the price of 1,000 results, lowest first. */
  sort?: Sort;
  /** How many plans, 1 to 1,000. 50 when left out. */
  limit?: number;
}

export interface ProvidersOptions {
  /** One provider's slug or name, like "bright-data" or "Bright Data", or a list of them. */
  provider: string | string[];
}

/** Every API on our sheet, one entry each, its id the API's slug, like "email-finder". */
export function datacircleApis(options: ApisOptions = {}) {
  return {
    name: "datacircle-apis",
    schema: apiSchema,
    load: async (context) => {
      const apis = matching(objects(await get("/apis")).map(briefApi), options.query);
      await keep(context, apis.map((api) => ({ id: String(api.slug), data: api })));
      context.logger.info(`${apis.length} APIs from Datacircle`);
    },
  } satisfies Loader;
}

/** One API's plans, best first, or each of a list of APIs: its id the API's slug and the plan's rank, like "email-finder/1". */
export function datacircleBestPlans(options: BestPlansOptions) {
  const apis = list(options?.api, "api");
  return {
    name: "datacircle-best-plans",
    schema: planSchema,
    load: async (context) => {
      const entries: { id: string; data: Answer }[] = [];
      for (const api of apis) {
        const best = object(await get(apiPath(api), { limit: options.limit }));
        const slug = typeof best.slug === "string" ? best.slug : slugify(api);
        objects(best.plans).forEach((plan, index) => {
          const data = briefPlan(plan, slug);
          entries.push({ id: `${slug}/${typeof data.rank === "number" ? data.rank : index + 1}`, data });
        });
      }
      await keep(context, entries);
      context.logger.info(`${entries.length} best plans from Datacircle`);
    },
  } satisfies Loader;
}

/** Plans found by API, words and order: its id the API's, provider's and plan's slugs, like "email-finder/getprospect/growth-50k". */
export function datacirclePlans(options: PlansOptions = {}) {
  const limit = options.limit ?? PAGE;
  if (!Number.isInteger(limit) || limit < 1 || limit > MOST_PLANS) {
    throw new DatacircleError(0, `datacircle: limit must be a whole number from 1 to ${MOST_PLANS}`);
  }
  return {
    name: "datacircle-plans",
    schema: planSchema,
    load: async (context) => {
      const plans = await searchPlans({ ...options, limit });
      await keep(context, plans);
      context.logger.info(`${plans.length} plans from Datacircle`);
    },
  } satisfies Loader;
}

/** One provider, or each of a list: its rank and plans on every API it has plans on, its id the provider's slug, like "bright-data". */
export function datacircleProviders(options: ProvidersOptions) {
  const providers = list(options?.provider, "provider");
  return {
    name: "datacircle-providers",
    schema: providerSchema,
    load: async (context) => {
      const entries: { id: string; data: Answer }[] = [];
      for (const provider of providers) {
        const data = briefProvider(object(await get(providerPath(provider))));
        entries.push({ id: String(data.slug ?? slugify(provider)), data });
      }
      await keep(context, entries);
      context.logger.info(`${entries.length} providers from Datacircle`);
    },
  } satisfies Loader;
}

export interface LivePlansFilter {
  /** Only this API's plans: its slug or name, like "email-finder". */
  api?: string;
  /** Words that must all appear in the provider's or plan's name, like "bright data". */
  query?: string;
  /** "score" (the default), "provider" or "price". */
  sort?: Sort;
  /** How many plans, 1 to 50. 10 when left out. */
  limit?: number;
  /** How many found plans to skip first. 0 when left out. */
  offset?: number;
}

/** Every API, called on each request: getLiveCollection(name, { query }) and getLiveEntry(name, "email-finder"). */
export function datacircleLiveApis(): LiveLoader<DatacircleApi, { id: string }, ApisOptions, DatacircleError> {
  return {
    name: "datacircle-live-apis",
    loadCollection: async ({ filter }) =>
      live(async () => {
        const apis = matching(objects(await get("/apis")).map(briefApi), filter?.query);
        return { entries: apis.map((api) => ({ id: String(api.slug), data: api as DatacircleApi })) };
      }),
    loadEntry: async ({ filter }) =>
      live(async () => {
        const wanted = slugify(filter.id);
        const api = objects(await get("/apis"))
          .map(briefApi)
          .find((item) => item.slug === filter.id || item.slug === wanted || slugify(String(item.api)) === wanted);
        return api ? { id: String(api.slug), data: api as DatacircleApi } : undefined;
      }),
  };
}

/** Plans found by API, words and order, called on each request: getLiveCollection(name, { api, query, sort, limit, offset }). */
export function datacircleLivePlans(): LiveLoader<DatacirclePlan, { id: string }, LivePlansFilter, DatacircleError> {
  return {
    name: "datacircle-live-plans",
    loadCollection: async ({ filter }) =>
      live(async () => {
        const answer = object(await get("/plans", { ...filter }));
        const plans = identified(objects(answer.plans), await slugs());
        return { entries: plans.map(({ id, data }) => ({ id, data: data as DatacirclePlan })) };
      }),
    loadEntry: async () => ({
      error: new DatacircleError(0, "datacircle: a plan has no entry of its own: getLiveCollection with { api, query, sort, limit, offset }"),
    }),
  };
}

/** Providers, called on each request: getLiveEntry(name, "bright-data") and getLiveCollection(name, { providers: [...] }). */
export function datacircleLiveProviders(): LiveLoader<
  DatacircleProvider,
  { id: string },
  { providers: string[] },
  DatacircleError
> {
  return {
    name: "datacircle-live-providers",
    loadCollection: async ({ filter }) =>
      live(async () => {
        const providers = list(filter?.providers, "providers");
        const entries: { id: string; data: DatacircleProvider }[] = [];
        for (const provider of providers) {
          const data = briefProvider(object(await get(providerPath(provider)))) as DatacircleProvider;
          // A provider named twice (by slug and by name) is one entry.
          if (!entries.some((entry) => entry.id === data.slug)) entries.push({ id: data.slug, data });
        }
        return { entries };
      }),
    loadEntry: async ({ filter }) =>
      live(async () => {
        try {
          const data = briefProvider(object(await get(providerPath(filter.id)))) as DatacircleProvider;
          return { id: data.slug, data };
        } catch (error) {
          // No provider of that slug: Astro's own not-found answer.
          if (error instanceof DatacircleError && error.status === 404) return undefined;
          throw error;
        }
      }),
  };
}

// Puts a load's entries in the store in place of the last build's, each checked by the collection's schema.
async function keep(context: LoaderContext, entries: { id: string; data: Answer }[]): Promise<void> {
  const parsed = [];
  for (const { id, data } of entries) {
    parsed.push({ id, data: await context.parseData({ id, data }) });
  }
  context.store.clear();
  for (const { id, data } of parsed) {
    context.store.set({ id, data, digest: context.generateDigest(data) });
  }
}

// A live loader's answer, or its error returned as Astro asks, never thrown.
async function live<T>(load: () => Promise<T>): Promise<T | { error: DatacircleError }> {
  try {
    return await load();
  } catch (error) {
    return { error: error instanceof DatacircleError ? error : new DatacircleError(0, `datacircle: ${(error as Error).message}`) };
  }
}

// One name or a list of names, none empty.
function list(value: string | string[] | undefined, name: string): string[] {
  const names = (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string" && item.trim() !== "");
  if (names.length === 0) throw new DatacircleError(0, `datacircle: ${name} needs a slug or a name, like ${EXAMPLES[name]}`);
  return names;
}

const EXAMPLES: Record<string, string> = { api: '"email-finder"', provider: '"bright-data"', providers: '["bright-data"]' };

// The APIs whose name or slug holds every word of the query, in the sheet's order.
function matching(apis: Answer[], query: string | undefined): Answer[] {
  const words = (query ?? "").toLowerCase().split(/[\s-]+/).filter(Boolean);
  return apis.filter((api) => {
    const name = `${String(api.api ?? "")} ${String(api.slug ?? "").replace(/-/g, " ")}`.toLowerCase();
    return words.every((word) => name.includes(word));
  });
}

// Plans page after page, up to the limit or the last one found.
async function searchPlans(options: PlansOptions & { limit: number }): Promise<{ id: string; data: Answer }[]> {
  const found: Answer[] = [];
  for (let offset = 0; found.length < options.limit; offset += PAGE) {
    const answer = object(
      await get("/plans", { api: options.api, query: options.query, sort: options.sort, limit: Math.min(PAGE, options.limit - found.length), offset }),
    );
    const plans = objects(answer.plans);
    found.push(...plans);
    const total = typeof answer.total === "number" ? answer.total : 0;
    if (plans.length === 0 || offset + plans.length >= total) break;
  }
  return identified(found, await slugs());
}

// Each plan with its API's slug and an id from its API's, provider's and plan's slugs; a second plan of the same names gets -2.
function identified(plans: Answer[], apiSlugs: Map<string, string>): { id: string; data: Answer }[] {
  const seen = new Map<string, number>();
  return plans.map((plan) => {
    const apiSlug = apiSlugs.get(String(plan.api)) ?? slugify(String(plan.api ?? ""));
    const base = `${apiSlug}/${slugify(String(plan.provider ?? ""))}/${slugify(String(plan.plan ?? ""))}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { id: count === 1 ? base : `${base}-${count}`, data: briefPlan(plan, apiSlug) };
  });
}

// The APIs' slugs by name, read once an hour: a plan names its API, never its slug.
let slugsRead: { at: number; slugs: Promise<Map<string, string>> } | undefined;
function slugs(): Promise<Map<string, string>> {
  if (!slugsRead || Date.now() - slugsRead.at > 3_600_000) {
    const read = get("/apis").then((apis) => new Map(objects(apis).map((api) => [String(api.api), String(api.slug)])));
    slugsRead = { at: Date.now(), slugs: read };
    read.catch(() => {
      slugsRead = undefined;
    });
  }
  return slugsRead.slugs;
}
