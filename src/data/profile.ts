import type { Degree, Profile, Project, Publication } from "./types";

export const profile: Profile = {
  name: "Sissy Themeli",
  role: "Staff Software Engineer",
  employer: "Unitary",
  employerUrl: "https://www.unitary.ai/",
  location: "Athens, Greece",
  tagline:
    "I build the platforms that let AI agents do real work in production, on scalable, distributed backends.",
  headline: "AI agents and distributed systems",
  bio: [
    "I'm a software engineer based in Athens, Greece, with over ten years of experience designing scalable backend systems, APIs and microservices in startups. I have built event-driven architectures that process millions of items, and I work mainly with Python, Temporal, Kubernetes and AWS.",
    "At Unitary I architected a Temporal-based workflow orchestration platform where AI agents and human experts automate back-office work in insurance and healthcare. I also build AI coding agents that turn business procedures into running workflows, with a focus on context and harness engineering.",
    "I care about clean architecture, testing, CI/CD and observability, whether the code is written by people or by AI. I have mentored engineers and led knowledge sharing across teams.",
  ],
  cvPdfPath: null,
  contactEmail: null,
  bookingUrl: null,
  socials: [
    { label: "GitHub", url: "https://github.com/sissythem" },
    { label: "LinkedIn", url: "https://www.linkedin.com/in/sthemeli/" },
    {
      label: "Scholar",
      url: "https://scholar.google.com/citations?user=Z617qUsAAAAJ",
    },
  ],
};

export const interests: readonly string[] = [
  "Agentic workflows",
  "Context and harness engineering",
  "Event-driven architecture",
  "Multi-agent systems",
  "Observability and testing",
];

export const education: readonly Degree[] = [
  {
    title: "M.Sc. in Computer Science",
    year: 2018,
    institution: "Dep. of Informatics, University of Athens",
  },
  {
    title: "B.Sc. in Management Science & Technology",
    year: 2013,
    institution: "Athens University of Economics and Business",
  },
];

export const projects: readonly Project[] = [
  {
    name: "tiered-review",
    url: "https://github.com/sissythem/tiered-review",
    language: "Python",
    licence: "MIT",
    summary:
      "AI pull-request reviews for GitHub that spend effort in proportion to risk. A calibrated classifier triages each pull request, Claude Code reviews it at the depth it needs, and deterministic code decides what is posted, approved and merged.",
    links: [
      { label: "Releases", url: "https://github.com/sissythem/tiered-review/releases" },
      { label: "Article", url: "/writing/ai-reviewer-allowed-to-merge/" },
    ],
  },
  {
    name: "brain-kit",
    url: "https://github.com/sissythem/brain-kit",
    language: "Go",
    licence: "MIT",
    summary:
      "Long-term memory for Claude Code, kept in separate compartments for an employer's work, a side project and personal life. Each compartment has its own Claude profile and vault of notes, and session hooks state which way content may move between them.",
    links: [
      { label: "Releases", url: "https://github.com/sissythem/brain-kit/releases" },
      { label: "Article", url: "/writing/second-brain-in-compartments/" },
    ],
  },
  {
    name: "taintguard",
    url: "https://github.com/sissythem/taintguard",
    language: "TypeScript",
    licence: "Apache-2.0",
    summary:
      "Stops untrusted data from steering an AI agent's tool calls. An MCP proxy checks every call against a policy: a value from an email or a web page reaches a sensitive argument, such as an email's recipient, only when its origin is proven trusted or the person approves that one call.",
    links: [
      { label: "Policy", url: "https://github.com/sissythem/taintguard/blob/main/docs/policy.md" },
      { label: "Approvals", url: "https://github.com/sissythem/taintguard/blob/main/docs/approvals.md" },
    ],
  },
  {
    name: "exposure-check",
    url: "https://github.com/sissythem/exposure-check",
    language: "Python",
    licence: "Apache-2.0",
    summary:
      "In early development. A command-line check to run before publishing a story, which will list what in its files and draft could identify a source: GPS positions, author names in tracked changes, and details that narrow a source down to a few people. It runs entirely on your machine.",
    links: [
      { label: "Design", url: "https://github.com/sissythem/exposure-check/blob/main/design/overview.md" },
    ],
  },
];

export const publications: readonly Publication[] = [
  {
    title: "A study of text representations for Hate Speech Detection",
    authors: "Chrysoula Themeli, George Giannakopoulos, Nikiforos Pittaras",
    venue: "Springer Nature Switzerland",
    year: 2023,
    links: [
      {
        label: "Publisher",
        url: "https://link.springer.com/chapter/10.1007/978-3-031-24340-0_32",
      },
    ],
  },
  {
    title:
      "DARE platform: a developer-friendly and self-optimising workflows-as-a-service framework for e-science on the cloud",
    authors:
      "Iraklis A. Klampanos, Chrysoula Themeli, Alessandro Spinuso, Rosa Filgueira, Malcolm Atkinson, André Gemünd, Vangelis Karkaletsis",
    venue: "Journal of Open Source Software",
    year: 2020,
    links: [
      {
        label: "PDF",
        url: "https://joss.theoj.org/papers/10.21105/joss.02664.pdf",
      },
    ],
  },
];
