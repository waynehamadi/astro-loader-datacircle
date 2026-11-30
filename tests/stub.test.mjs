// Each loader against a stub of the API on 127.0.0.1, its answers shaped as the live API's (nulls, ~90 keys a plan, refusals in words).
// Run: npm test

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

import {
  BASE_URL,
  DatacircleError,
  datacircleApis,
  datacircleBestPlans,
  datacircleLiveApis,
  datacircleLivePlans,
  datacircleLiveProviders,
  datacirclePlans,
  datacircleProviders,
} from "../dist/index.js";

const APIS = [
  { api: "Employee profile", slug: "linkedin-profile", plans: 4556, providers: 425, sheetPage: "https://datacircle.dev/linkedin-profile-api-pricing", bestPage: "https://datacircle.dev/best-linkedin-profile-api", best: { provider: "Reverse Contact", plan: "Plus", score: 76.9, perThousand: 0.1497 } },
  { api: "Employee email", slug: "email-finder", plans: 5456, providers: 300, sheetPage: "https://datacircle.dev/email-finder-api-pricing", bestPage: "https://datacircle.dev/best-email-finder-api", best: { provider: "GetProspect", plan: "Growth 50k", score: 84.1, perThousand: null } },
  { api: "Domain WHOIS", slug: "domain-whois", plans: 12, providers: 5, sheetPage: "https://datacircle.dev/domain-whois-api-pricing", bestPage: null, best: null },
];

function plan(api, provider, name, extra = {}) {
  return {
    provider, api, plan: name, website: "https://example.com", pricingPage: "https://example.com/pricing", pitch: "A pitch.",
    strengths: ["found live"], aggregators: [], waterfall: null, billing: "monthly", pay: 49, currency: "USD", score: 80, units: 1000,
    unit: "credit", perThousand: 0.49, notFoundPerThousand: 0, latencyMs: 812, docs: "https://example.com/docs",
    page: `https://datacircle.dev/x/${provider}`, rank: null, call: "GET /x", fields: ["email"], ...extra,
  };
}

const calls = [];
let refuseNextWith429 = false;
let server;
let stubBase;
const realFetch = globalThis.fetch;

before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url, "http://stub");
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), agent: req.headers["user-agent"] });
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    if (refuseNextWith429) {
      refuseNextWith429 = false;
      return send(429, { error: "too many calls" }, { "Retry-After": "1" });
    }
    if (url.pathname === "/v1/apis") return send(200, APIS);
    const best = url.pathname.match(/^\/v1\/apis\/([^/]+)\/best$/);
    if (best) {
      const asked = decodeURIComponent(best[1]);
      const api = APIS.find((a) => a.slug === asked.toLowerCase() || a.api === asked);
      if (!api) return send(404, { error: `no API has the slug ${asked}`, slugs: APIS.map((a) => a.slug) });
      const limit = Number(url.searchParams.get("limit") ?? 10);
      const plans = Array.from({ length: Math.min(limit, 3) }, (_, i) => plan(api.api, `P${i + 1}`, "Pro", { rank: i + 1, score: 90 - i }));
      return send(200, { api: api.api, slug: api.slug, sheetPage: api.sheetPage, bestPage: api.bestPage, total: api.plans, plans });
    }
    if (url.pathname === "/v1/plans") {
      const limit = Number(url.searchParams.get("limit") ?? 10);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      if (limit > 50) return send(400, { error: "limit must be 1 or more and 50 or less" });
      const total = 120;
      const all = Array.from({ length: total }, (_, i) =>
        plan(i % 2 ? "Employee email" : "Employee profile", i < 4 ? "GetProspect" : `Prov ${i}`, i < 4 ? "Growth 50k" : "Basic", { score: i % 3 ? null : 70 }),
      );
      return send(200, { total, offset, plans: all.slice(offset, offset + limit) });
    }
    const provider = url.pathname.match(/^\/v1\/providers\/([^/]+)$/);
    if (provider) {
      const asked = decodeURIComponent(provider[1]);
      if (!["bright-data", "Bright Data"].includes(asked)) {
        return send(404, { error: `no provider has the slug ${asked}: find one by name at /v1/plans?query=<its name>, each plan's provider` });
      }
      return send(200, {
        provider: "Bright Data", slug: "bright-data", website: "https://brightdata.com",
        apis: [{ api: "Employee profile", slug: "linkedin-profile", rank: 86, sheetPage: APIS[0].sheetPage, bestPage: APIS[0].bestPage, plans: [plan("Employee profile", "Bright Data", "Pay as you go", { rank: 86 })] }],
      });
    }
    send(404, { error: "not found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  stubBase = `http://127.0.0.1:${server.address().port}/v1`;
  globalThis.fetch = (url, init) => realFetch(String(url).replace(BASE_URL, stubBase), init);
});

after(() => {
  globalThis.fetch = realFetch;
  server.close();
});

// A loader's context as Astro gives it: the store, the schema's own parse, a digest, a logger.
function context(loader) {
  const entries = new Map();
  return {
    entries,
    collection: "test",
    store: {
      clear: () => entries.clear(),
      set: (entry) => (entries.set(entry.id, entry), true),
      get: (id) => entries.get(id),
      entries: () => [...entries.entries()],
      keys: () => [...entries.keys()],
      values: () => [...entries.values()],
      delete: (id) => entries.delete(id),
      has: (id) => entries.has(id),
      addModuleImport: () => {},
    },
    meta: new Map(),
    logger: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    config: {},
    parseData: async ({ data }) => loader.schema.parse(data),
    generateDigest: (data) => JSON.stringify(data).length.toString(16),
    renderMarkdown: async () => ({ html: "" }),
  };
}

test("datacircleApis: every API, its id its slug, nulls left out, a query keeping only matching APIs", async () => {
  const loader = datacircleApis();
  assert.equal(loader.name, "datacircle-apis");
  const ctx = context(loader);
  ctx.store.set({ id: "stale", data: {} });
  await loader.load(ctx);
  assert.deepEqual([...ctx.entries.keys()], ["linkedin-profile", "email-finder", "domain-whois"]);
  assert.equal(ctx.entries.get("email-finder").data.best.provider, "GetProspect");
  assert.equal("perThousand" in ctx.entries.get("email-finder").data.best, false);
  assert.equal("bestPage" in ctx.entries.get("domain-whois").data, false);
  assert.ok(ctx.entries.get("email-finder").digest);
  assert.match(calls.at(-1).agent, /^datacircle-astro-loader\/0\.1\.0$/);

  const email = datacircleApis({ query: "email" });
  const ctx2 = context(email);
  await email.load(ctx2);
  assert.deepEqual([...ctx2.entries.keys()], ["email-finder"]);
  const profile = datacircleApis({ query: "linkedin profile" });
  const ctx3 = context(profile);
  await profile.load(ctx3);
  assert.deepEqual([...ctx3.entries.keys()], ["linkedin-profile"]);
});

test("datacircleBestPlans: one or many APIs by slug or name, ids slug/rank, the limit sent", async () => {
  const loader = datacircleBestPlans({ api: ["email-finder", "Employee profile"], limit: 2 });
  const ctx = context(loader);
  await loader.load(ctx);
  assert.deepEqual([...ctx.entries.keys()], ["email-finder/1", "email-finder/2", "linkedin-profile/1", "linkedin-profile/2"]);
  const first = ctx.entries.get("email-finder/1").data;
  assert.equal(first.apiSlug, "email-finder");
  assert.equal(first.rank, 1);
  assert.equal(first.provider, "P1");
  assert.equal("pitch" in first, false);
  assert.equal(calls.at(-2).query.limit, "2");
  assert.equal(calls.at(-1).path, "/v1/apis/Employee%20profile/best");

  const nope = datacircleBestPlans({ api: "nope" });
  await assert.rejects(nope.load(context(nope)), (error) => error instanceof DatacircleError && error.status === 404 && /no API has the slug nope/.test(error.message));
  assert.throws(() => datacircleBestPlans({ api: [] }), /api needs a slug or a name/);
});

test("datacirclePlans: page after page to the limit, ids from slugs with -2 for a second of the same names, filters sent", async () => {
  const before = calls.length;
  const loader = datacirclePlans({ query: "growth", sort: "price", limit: 120 });
  const ctx = context(loader);
  await loader.load(ctx);
  const planCalls = calls.slice(before).filter((call) => call.path === "/v1/plans");
  assert.deepEqual(planCalls.map((call) => [call.query.limit, call.query.offset]), [["50", "0"], ["50", "50"], ["20", "100"]]);
  assert.equal(planCalls[0].query.sort, "price");
  assert.equal(planCalls[0].query.query, "growth");
  assert.equal(ctx.entries.size, 120);
  const ids = [...ctx.entries.keys()];
  assert.deepEqual(ids.slice(0, 4), ["linkedin-profile/getprospect/growth-50k", "email-finder/getprospect/growth-50k", "linkedin-profile/getprospect/growth-50k-2", "email-finder/getprospect/growth-50k-2"]);
  assert.equal(new Set(ids).size, 120);
  const unscored = ctx.entries.get("email-finder/getprospect/growth-50k").data;
  assert.equal("score" in unscored, false);
  assert.equal(unscored.apiSlug, "email-finder");

  const few = datacirclePlans();
  const ctx2 = context(few);
  await few.load(ctx2);
  assert.equal(ctx2.entries.size, 50);
  assert.throws(() => datacirclePlans({ limit: 1001 }), /limit must be a whole number from 1 to 1000/);
  assert.throws(() => datacirclePlans({ limit: 0 }), /limit must be/);
});

test("datacircleProviders: by slug or name, each API's rank and plans", async () => {
  const loader = datacircleProviders({ provider: ["bright-data", "Bright Data"] });
  const ctx = context(loader);
  await loader.load(ctx);
  assert.deepEqual([...ctx.entries.keys()], ["bright-data"]);
  const data = ctx.entries.get("bright-data").data;
  assert.equal(data.apis[0].rank, 86);
  assert.equal(data.apis[0].plans[0].apiSlug, "linkedin-profile");
  const nope = datacircleProviders({ provider: "nope" });
  await assert.rejects(nope.load(context(nope)), /no provider has the slug nope/);
});

test("a 429 is waited for once, then called again", async () => {
  refuseNextWith429 = true;
  const loader = datacircleApis();
  const ctx = context(loader);
  const started = Date.now();
  await loader.load(ctx);
  assert.ok(Date.now() - started >= 900);
  assert.equal(ctx.entries.size, 3);
});

test("the API down: a DatacircleError in words, status 0", async () => {
  globalThis.fetch = (url, init) => realFetch(String(url).replace(BASE_URL, "http://127.0.0.1:9/v1"), init);
  try {
    const loader = datacircleApis();
    await assert.rejects(loader.load(context(loader)), (error) => error instanceof DatacircleError && error.status === 0 && /^datacircle: /.test(error.message));
  } finally {
    globalThis.fetch = (url, init) => realFetch(String(url).replace(BASE_URL, stubBase), init);
  }
});

test("datacircleLiveApis: the collection by query, an entry by slug or name, none for a slug no API has", async () => {
  const loader = datacircleLiveApis();
  const all = await loader.loadCollection({ collection: "apis" });
  assert.equal(all.entries.length, 3);
  const some = await loader.loadCollection({ collection: "apis", filter: { query: "whois" } });
  assert.deepEqual(some.entries.map((e) => e.id), ["domain-whois"]);
  assert.equal((await loader.loadEntry({ collection: "apis", filter: { id: "email-finder" } })).data.api, "Employee email");
  assert.equal((await loader.loadEntry({ collection: "apis", filter: { id: "Employee email" } })).id, "email-finder");
  assert.equal(await loader.loadEntry({ collection: "apis", filter: { id: "nope" } }), undefined);
});

test("datacircleLivePlans: the filter sent as it is, errors returned and never thrown", async () => {
  const loader = datacircleLivePlans();
  const found = await loader.loadCollection({ collection: "plans", filter: { api: "email-finder", sort: "price", limit: 5, offset: 10 } });
  assert.equal(found.entries.length, 5);
  assert.deepEqual(calls.at(-1).query, { api: "email-finder", sort: "price", limit: "5", offset: "10" });
  const refused = await loader.loadCollection({ collection: "plans", filter: { limit: 51 } });
  assert.ok(refused.error instanceof DatacircleError);
  assert.match(refused.error.message, /limit must be 1 or more and 50 or less/);
  const entry = await loader.loadEntry({ collection: "plans", filter: { id: "x" } });
  assert.match(entry.error.message, /getLiveCollection/);
});

test("datacircleLiveProviders: an entry by slug or name, undefined for none, a collection of the providers named, each once", async () => {
  const loader = datacircleLiveProviders();
  assert.equal((await loader.loadEntry({ collection: "p", filter: { id: "Bright Data" } })).id, "bright-data");
  assert.equal(await loader.loadEntry({ collection: "p", filter: { id: "nope" } }), undefined);
  const both = await loader.loadCollection({ collection: "p", filter: { providers: ["bright-data", "Bright Data"] } });
  assert.deepEqual(both.entries.map((e) => e.id), ["bright-data"]);
  const none = await loader.loadCollection({ collection: "p" });
  assert.match(none.error.message, /providers needs a slug or a name/);
});
