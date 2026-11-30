// The shape of each entry, for Astro's type checks and editor hints. A collection that sets its own schema overrides these:
// extend them (apiSchema.extend({...})) rather than write one from nothing.

import { z } from "astro/zod";

/** One plan: its provider, its score out of 100, its price and its pages. */
export const planSchema = z.object({
  /** The API's name, like "Employee email". */
  api: z.string(),
  /** The API's slug, like "email-finder". */
  apiSlug: z.string().optional(),
  /** Its place on the API's best list, 1 the best. Plans with no score have none. */
  rank: z.number().optional(),
  provider: z.string(),
  plan: z.string(),
  /** Our score out of 100, from real calls on our account. */
  score: z.number().optional(),
  /** The price of 1,000 results, in dollars. */
  perThousand: z.number().optional(),
  /** The price of 1,000 calls that find nothing, in dollars. */
  notFoundPerThousand: z.number().optional(),
  /** How the plan bills, like "monthly", "one-time", "on-demand" or "free". */
  billing: z.string().optional(),
  /** The plan's whole price, in its own currency. */
  pay: z.number().optional(),
  currency: z.string().optional(),
  /** How many units the plan's price buys, and what a unit is, like "credit" or "request". */
  units: z.number().optional(),
  unit: z.string().optional(),
  strengths: z.array(z.string()),
  /** How long a call took in our tests, in milliseconds. */
  latencyMs: z.number().optional(),
  /** The plan's page on datacircle.dev. */
  page: z.string().optional(),
  pricingPage: z.string().optional(),
  docs: z.string().optional(),
});

/** One API on our sheet: how many plans and providers it has, its best plan and its pages. */
export const apiSchema = z.object({
  /** The API's name, like "Employee email". */
  api: z.string(),
  /** Its slug, like "email-finder". */
  slug: z.string(),
  plans: z.number().optional(),
  providers: z.number().optional(),
  /** Its sheet of every plan on datacircle.dev. */
  sheetPage: z.string().optional(),
  /** Its page of the best plans on datacircle.dev. */
  bestPage: z.string().optional(),
  best: z
    .object({
      provider: z.string(),
      plan: z.string(),
      score: z.number().optional(),
      perThousand: z.number().optional(),
    })
    .optional(),
});

/** One provider on every API it has plans on: its rank on each and its plans there. */
export const providerSchema = z.object({
  provider: z.string(),
  /** Its slug, like "bright-data". */
  slug: z.string(),
  website: z.string().optional(),
  apis: z.array(
    z.object({
      api: z.string(),
      slug: z.string(),
      /** Its best plan's place on the API's best list, 1 the best. */
      rank: z.number().optional(),
      sheetPage: z.string().optional(),
      bestPage: z.string().optional(),
      plans: z.array(planSchema),
    }),
  ),
});

export type DatacirclePlan = z.infer<typeof planSchema>;
export type DatacircleApi = z.infer<typeof apiSchema>;
export type DatacircleProvider = z.infer<typeof providerSchema>;
