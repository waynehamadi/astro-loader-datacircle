# Datacircle loaders for Astro

Find the best GTM APIs from your Astro site. We benchmark all the GTM APIs. We put the results on [datacircle.dev](https://datacircle.dev).

This package adds content loaders for Datacircle's open API, https://api.datacircle.dev/v1. You need no key and no account.

| Loader | For | Call |
| --- | --- | --- |
| `datacircleApis` | `defineCollection` | `GET /apis` |
| `datacircleBestPlans` | `defineCollection` | `GET /apis/{slug}/best` |
| `datacirclePlans` | `defineCollection` | `GET /plans` |
| `datacircleProviders` | `defineCollection` | `GET /providers/{slug}` |
| `datacircleLiveApis` | `defineLiveCollection` | `GET /apis` |
| `datacircleLivePlans` | `defineLiveCollection` | `GET /plans` |
| `datacircleLiveProviders` | `defineLiveCollection` | `GET /providers/{slug}` |

`datacircleApis`, `datacircleBestPlans`, `datacirclePlans` and `datacircleProviders` load at build time. The live loaders call the API on each request.

## Install

```bash
npm install @datacircle/astro-loader
```

You need Astro 6 or 7 and Node 22.12 or later.

## Collections

Add the collections to `src/content.config.ts`:

```ts
import { defineCollection } from "astro:content";
import { datacircleApis, datacircleBestPlans, datacirclePlans, datacircleProviders } from "@datacircle/astro-loader";

export const collections = {
  apis: defineCollection({ loader: datacircleApis() }),
  bestEmailFinders: defineCollection({ loader: datacircleBestPlans({ api: "email-finder", limit: 5 }) }),
  cheapest: defineCollection({ loader: datacirclePlans({ api: "email-finder", sort: "price", limit: 100 }) }),
  providers: defineCollection({ loader: datacircleProviders({ provider: ["bright-data", "getprospect"] }) }),
};
```

Then on a page:

```astro
---
import { getCollection } from "astro:content";
const plans = await getCollection("bestEmailFinders");
---
<ol>
  {plans.map(({ data }) => <li><a href={data.page}>{data.provider} {data.plan}</a>: {data.score}/100</li>)}
</ol>
```

- **datacircleApis** lists every API on our sheet, with the best plan for each. Pass `query: "email"` to keep the APIs with each query word in the API name.
- **datacircleBestPlans** gives one API's plans, best first, by score out of 100. Set `api` to a slug like `email-finder`, a name like `Employee email`, or a list of APIs. Set `limit` from 1 to 50 plans for each API. Leave `limit` out and you get 10.
- **datacirclePlans** searches every plan by API and by words in the provider name or the plan name. Sort by `score`, `provider` or `price`. Set `limit` from 1 to 1,000. Leave `limit` out and you get 50.
- **datacircleProviders** gives one provider, or a list, with the provider's rank and plans on each API.

Each entry has an id like these:

| Entry | Id |
| --- | --- |
| API | `email-finder` |
| Best plan | `email-finder/1` |
| Plan | `email-finder/getprospect/growth-50k` |
| Provider | `bright-data` |

## Live collections

Live collections need a server adapter, like `@astrojs/node`. Add the collections to `src/live.config.ts`:

```ts
import { defineLiveCollection } from "astro:content";
import { datacircleLiveApis, datacircleLivePlans, datacircleLiveProviders } from "@datacircle/astro-loader";

export const collections = {
  liveApis: defineLiveCollection({ loader: datacircleLiveApis() }),
  livePlans: defineLiveCollection({ loader: datacircleLivePlans() }),
  liveProviders: defineLiveCollection({ loader: datacircleLiveProviders() }),
};
```

Then on a server-rendered page:

```astro
---
export const prerender = false;
import { getLiveCollection, getLiveEntry } from "astro:content";

const { entries, error } = await getLiveCollection("livePlans", { api: "email-finder", sort: "price", limit: 5 });
const { entry } = await getLiveEntry("liveProviders", "bright-data");
---
```

- `getLiveCollection("liveApis", { query })` and `getLiveEntry("liveApis", "email-finder")`
- `getLiveCollection("livePlans", { api, query, sort, limit, offset })`, with a `limit` of 1 to 50
- `getLiveCollection("liveProviders", { providers: ["bright-data"] })` and `getLiveEntry("liveProviders", "bright-data")`

## Entries

Each plan comes with `provider`, `plan`, `rank`, `score` and `perThousand`, the price of 1,000 results in dollars. Plans hold `pay`, the price of the plan, and `currency`, the currency of `pay`. The `page` field holds the link to the plan's page on datacircle.dev. The `pricingPage` and `docs` fields link the provider's pages.

The package exports the schemas `apiSchema`, `planSchema` and `providerSchema`. Extend a schema with `.extend()` to add fields of your own.

## Errors

A failed call gives a `DatacircleError` with the API's own words, like `sort must be one of: score, provider, price`. A failed call stops the build. A live loader returns the error as `error`. An id that matches nothing returns no entry.

The API takes 60 calls a minute from one address. After a 429, the loader waits, then calls again one time.

## Links

- Website: https://datacircle.dev
- API: https://api.datacircle.dev/v1
- Spec: https://api.datacircle.dev/v1/openapi.json

MIT License.
