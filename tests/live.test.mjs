// Each loader on the live API, https://api.datacircle.dev/v1, as a site's build and a server page call it. Run: npm run test:live

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  datacircleApis,
  datacircleBestPlans,
  datacircleLiveApis,
  datacircleLivePlans,
  datacircleLiveProviders,
  datacirclePlans,
  datacircleProviders,
} from "../dist/index.js";

function context(loader) {
  const entries = new Map();
  return {
    entries,
    collection: "live",
    store: { clear: () => entries.clear(), set: (entry) => (entries.set(entry.id, entry), true) },
    meta: new Map(),
    logger: { info: (line) => console.log(`  ${loader.name}: ${line}`), warn: () => {}, error: () => {}, debug: () => {} },
    config: {},
    parseData: async ({ data }) => loader.schema.parse(data),
    generateDigest: (data) => JSON.stringify(data).length.toString(16),
  };
}

test("live: every API, the best email finder plans, plans by price, a provider", async () => {
  const apis = datacircleApis();
  const a = context(apis);
  await apis.load(a);
  assert.ok(a.entries.size > 100);
  assert.equal(a.entries.get("email-finder").data.api, "Employee email");

  const best = datacircleBestPlans({ api: ["email-finder", "Employee profile"], limit: 3 });
  const b = context(best);
  await best.load(b);
  assert.deepEqual([...b.entries.keys()], ["email-finder/1", "email-finder/2", "email-finder/3", "linkedin-profile/1", "linkedin-profile/2", "linkedin-profile/3"]);
  console.log("  best email finder:", b.entries.get("email-finder/1").data.provider, b.entries.get("email-finder/1").data.plan, b.entries.get("email-finder/1").data.score);

  const plans = datacirclePlans({ api: "email-finder", sort: "price", limit: 75 });
  const p = context(plans);
  await plans.load(p);
  assert.equal(p.entries.size, 75);
  assert.equal(new Set(p.entries.keys()).size, 75);
  assert.ok([...p.entries.keys()].every((id) => id.startsWith("email-finder/")));

  const providers = datacircleProviders({ provider: ["bright-data", "Bright Data"] });
  const v = context(providers);
  await providers.load(v);
  assert.deepEqual([...v.entries.keys()], ["bright-data"]);
  assert.ok(v.entries.get("bright-data").data.apis.length > 10);
});

test("live: the three live loaders, and a refusal returned in the API's words", async () => {
  const apis = datacircleLiveApis();
  assert.equal((await apis.loadEntry({ collection: "a", filter: { id: "Employee email" } })).id, "email-finder");
  assert.ok((await apis.loadCollection({ collection: "a", filter: { query: "linkedin" } })).entries.length > 5);

  const plans = datacircleLivePlans();
  const found = await plans.loadCollection({ collection: "p", filter: { api: "Employee email", query: "getprospect", limit: 5 } });
  assert.equal(found.entries.length, 5);
  assert.ok(found.entries.every((entry) => entry.data.provider === "GetProspect"));
  const refused = await plans.loadCollection({ collection: "p", filter: { api: "nope" } });
  assert.match(refused.error.message, /^datacircle: api must be one of/);

  const providers = datacircleLiveProviders();
  assert.equal((await providers.loadEntry({ collection: "v", filter: { id: "bright-data" } })).data.provider, "Bright Data");
  assert.equal(await providers.loadEntry({ collection: "v", filter: { id: "no-such-provider-at-all" } }), undefined);
});
