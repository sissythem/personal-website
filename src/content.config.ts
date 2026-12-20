import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** Search engines cut meta descriptions longer than this. */
const SEARCH_DESCRIPTION_MAX = 160;

const writing = defineCollection({
  loader: glob({ base: "./src/content/writing", pattern: "**/*.md" }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string(),
        /** Shown under the title, on cards and in the RSS feed. */
        description: z.string(),
        /** The search result snippet, when `description` is longer than search engines show. */
        seoDescription: z.string().max(SEARCH_DESCRIPTION_MAX).optional(),
        pubDate: z.coerce.date(),
        updatedDate: z.coerce.date().optional(),
        tags: z.array(z.string()).default([]),
        draft: z.boolean().default(false),
        /** Shown above the article and used as its link preview image. */
        // The minimum size is checked in src/pages/writing/[slug].astro, because the image
        // isn't loaded yet when this schema runs.
        cover: image().optional(),
        coverAlt: z.string().optional(),
      })
      .refine((data) => data.description.length <= SEARCH_DESCRIPTION_MAX || data.seoDescription, {
        message: `The description is longer than ${SEARCH_DESCRIPTION_MAX} characters, which search results cut off. Add a shorter seoDescription.`,
        path: ["seoDescription"],
      })
      .refine((data) => !data.cover || data.coverAlt, {
        message: "Set coverAlt to describe the cover image.",
        path: ["coverAlt"],
      }),
});

export const collections = { writing };
