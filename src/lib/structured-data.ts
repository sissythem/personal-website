// schema.org JSON-LD for search engines. The home page describes the person and the site;
// each article points back to the person by @id.
import { profile } from "@/data/profile";
import type { Post } from "@/lib/posts";

export type JsonLd = Record<string, unknown>;

const LANGUAGE = "en-GB";

const personId = (site: URL) => new URL("#person", site).href;

/** The site's author, with enough fields to stand alone on pages that don't carry the Person block. */
function authorRef(site: URL): JsonLd {
  return { "@type": "Person", "@id": personId(site), name: profile.name, url: site.href };
}

export function personLd(site: URL, imageUrl: URL): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": personId(site),
    name: profile.name,
    url: site.href,
    image: imageUrl.href,
    jobTitle: profile.role,
    description: profile.tagline,
    worksFor: { "@type": "Organization", name: profile.employer, url: profile.employerUrl },
    homeLocation: { "@type": "Place", name: profile.location },
    sameAs: profile.socials.map((social) => social.url),
  };
}

export function websiteLd(site: URL): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": new URL("#website", site).href,
    url: site.href,
    name: profile.name,
    description: profile.tagline,
    inLanguage: LANGUAGE,
    publisher: { "@id": personId(site) },
  };
}

export function blogPostingLd(post: Post, site: URL, pageUrl: URL, imageUrl: URL): JsonLd {
  const { title, description, seoDescription, pubDate, updatedDate, tags } = post.data;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description: seoDescription ?? description,
    url: pageUrl.href,
    mainEntityOfPage: pageUrl.href,
    image: imageUrl.href,
    datePublished: pubDate.toISOString(),
    dateModified: (updatedDate ?? pubDate).toISOString(),
    inLanguage: LANGUAGE,
    author: authorRef(site),
    publisher: authorRef(site),
    ...(tags.length > 0 && { keywords: tags.join(", ") }),
  };
}

/** JSON for a <script> element: escapes "<" so text in the data can't close the element. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
