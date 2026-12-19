import type { ImageMetadata } from "astro";

/** A calendar month written as `YYYY-MM`. */
export type YearMonth = `${number}-${number}`;

export interface SocialLink {
  readonly label: string;
  readonly url: string;
}

export interface Profile {
  readonly name: string;
  readonly role: string;
  readonly employer: string;
  readonly employerUrl: string;
  readonly location: string;
  readonly tagline: string;
  /** What I do in a few words, used in the home page title and link preview. */
  readonly headline: string;
  readonly bio: readonly string[];
  /** Site-relative path to the CV PDF, or `null` to hide the CV button. */
  readonly cvPdfPath: string | null;
  /** Address for enquiries, or `null` to send people to LinkedIn instead. */
  readonly contactEmail: string | null;
  /** A scheduling link (e.g. Cal.com) for intro calls, or `null` to hide it. */
  readonly bookingUrl: string | null;
  readonly socials: readonly SocialLink[];
}

export interface Degree {
  readonly title: string;
  readonly year: number;
  readonly institution: string;
}

export interface Job {
  readonly title: string;
  readonly company: string;
  readonly companyUrl?: string;
  readonly summary: string;
  readonly location: string;
  readonly start: YearMonth;
  /** `null` means the role is current. */
  readonly end: YearMonth | null;
  readonly bullets: readonly string[];
  /** How many bullets to show before the rest are folded away. */
  readonly visibleBullets: number;
  readonly stack: readonly string[];
}

/** An open-source repository of mine, shown in the Open source section. */
export interface Project {
  readonly name: string;
  readonly url: string;
  /** The main language, as GitHub reports it. */
  readonly language: string;
  /** The licence, as its SPDX identifier. */
  readonly licence: string;
  readonly summary: string;
  /** Further links, such as the latest release or an article about the project. */
  readonly links: readonly SocialLink[];
}

export interface Publication {
  readonly title: string;
  readonly authors: string;
  readonly venue: string;
  readonly year: number;
  readonly links: readonly SocialLink[];
}

/** A headline figure in the stat strip on the home page. */
export interface Stat {
  readonly value: string;
  readonly label: string;
}

/** A kind of work I offer, shown in the "What I do" section. */
export interface Service {
  readonly title: string;
  readonly pitch: string;
  readonly deliverables: readonly string[];
  /** Who this is for, in one line. */
  readonly idealFor: string;
}

/** A piece of past work told as challenge, approach and outcome rather than as a CV bullet. */
export interface CaseStudy {
  readonly title: string;
  /** The organisation and years, e.g. "Unitary · 2024–2026". */
  readonly context: string;
  readonly challenge: string;
  readonly approach: string;
  readonly outcome: string;
  readonly stack: readonly string[];
  readonly links: readonly SocialLink[];
}

/** One step of how an engagement runs. */
export interface Step {
  readonly title: string;
  readonly detail: string;
}

/** A way to engage me, such as a fixed-scope review or a retainer. */
export interface Engagement {
  readonly title: string;
  readonly detail: string;
  readonly bestFor: string;
}

/** An organisation I've worked at, shown in the logo strip on the home page. */
export interface Organisation {
  readonly name: string;
  readonly url?: string;
  /** A single-colour logo on a transparent background, used as a CSS mask. Without one, the name is shown. */
  readonly logo?: ImageMetadata;
}
