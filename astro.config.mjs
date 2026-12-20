import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://sissy.themeli.me",
  integrations: [sitemap()],
  markdown: {
    shikiConfig: { theme: "github-dark" },
  },
});
