import { profile } from "@/data/profile";

export interface ContactLink {
  readonly href: string;
  readonly label: string;
}

const linkedIn = profile.socials.find((social) => social.label === "LinkedIn");

/** The main call to action: a booking link, then email, then LinkedIn. */
export function primaryContact(): ContactLink {
  if (profile.bookingUrl) return { href: profile.bookingUrl, label: "Book an intro call" };
  if (profile.contactEmail) return { href: `mailto:${profile.contactEmail}`, label: "Get in touch" };
  return { href: linkedIn?.url ?? "/about/", label: "Message me on LinkedIn" };
}

/** Whether a link leaves the site, so it gets `rel="noopener"`. */
export function isExternal(url: string): boolean {
  return url.startsWith("http");
}
