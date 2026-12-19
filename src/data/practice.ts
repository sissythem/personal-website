import demokritos from "@/assets/logos/demokritos.png";
import gnt from "@/assets/logos/gnt.png";
import linkedBusiness from "@/assets/logos/linked-business.png";
import unitary from "@/assets/logos/unitary.png";
import voiceweb from "@/assets/logos/voiceweb.png";
import type { CaseStudy, Engagement, Organisation, Service, Stat, Step } from "./types";

/**
 * Content for the home page: how I present my experience to prospective clients.
 * The CV-style material (roles, education, publications) lives in `profile.ts` and `experience.ts`
 * and is shown on /about/.
 */

/**
 * Whether the site advertises consulting work. While it's off, the home page is a portfolio: the
 * availability note, the "Ideal for" lines, the engagement section and the "Work with me" wording
 * are hidden. Turn it on to show them again.
 */
export const consulting = false;

export const hero = {
  eyebrow: "AI agents and distributed systems · Athens, Greece",
  headline: "I build the platforms that let AI agents do real work in production.",
  pitch:
    "Over ten years of backend and platform engineering in startups. Today I design agentic workflow systems where AI agents and human experts automate back-office work in regulated industries such as insurance and healthcare, and the tooling that makes coding agents reliable for engineering teams.",
  availability: "Open to consulting, advisory and fractional staff engineer work.",
} as const;

/** Where I've worked, most recent first. Logos are white-on-transparent PNGs in src/assets/logos/. */
export const organisations: readonly Organisation[] = [
  { name: "Unitary", url: "https://www.unitary.ai/", logo: unitary },
  { name: "Linked Business", url: "https://www.linkedbusiness.gr/", logo: linkedBusiness },
  { name: "NCSR Demokritos", url: "https://www.demokritos.gr/", logo: demokritos },
  { name: "VoiceWeb", url: "https://www.voiceweb.eu/", logo: voiceweb },
  { name: "GNT Information Systems", url: "http://www.gnt.gr/", logo: gnt },
];

export const stats: readonly Stat[] = [
  { value: "Agentic", label: "workflow platform I architected on Temporal, with AI agents deciding and human experts in the loop" },
  { value: "SOP → workflow", label: "AI agents that turn business procedures into running workflows and build integrations" },
  { value: "Millions", label: "of images and videos through a distributed, event-driven pipeline I redesigned" },
  { value: "10+", label: "years designing scalable backend and distributed systems" },
];

export const services: readonly Service[] = [
  {
    title: "Agentic workflow platforms",
    pitch:
      "Put AI agents into production on work that has to be right: durable execution, auditable decisions and a human in the loop when the model is unsure.",
    deliverables: [
      "Architecture for workflow orchestration on Temporal",
      "Workflow DSLs and execution graphs, with customer code isolated in its own workers",
      "Decision flows that escalate to human experts on low confidence",
      "Replay testing, recovery workflows and versioned rollouts",
    ],
    idealFor: "Teams automating back-office operations, especially in insurance, healthcare and finance.",
  },
  {
    title: "AI-assisted engineering",
    pitch:
      "Make coding agents a dependable part of how your team ships, not a toy that writes code nobody trusts.",
    deliverables: [
      "Context and harness engineering: skills, plugins and structured inputs for Claude Code",
      "Agents that build and extend integrations, with discovery, coding, testing and review",
      "Tiered AI code review that spends human attention where the risk is",
      "Guardrails for credentials and data leaks, and feedback loops from human review",
    ],
    idealFor: "Engineering teams that have adopted coding agents and want them to scale safely.",
  },
  {
    title: "Scalable backend architecture",
    pitch:
      "Redesign systems that have outgrown their first architecture into decoupled, event-driven services that cope with volume.",
    deliverables: [
      "Architecture reviews with a written migration plan",
      "Event-driven pipelines with message queues and back-pressure",
      "Microservices on Kubernetes and AWS, without the distributed-monolith trap",
      "APIs and data models in Python and Go",
    ],
    idealFor: "Startups hitting the limits of a monolith or a first-version pipeline.",
  },
  {
    title: "Platform engineering and observability",
    pitch:
      "Give engineers paved roads: tooling, CI/CD and telemetry so many services and many customers stay manageable.",
    deliverables: [
      "Developer CLIs for local runs, tracing and replay",
      "Shared, versioned CI/CD component libraries",
      "OpenTelemetry tracing with Prometheus, Grafana, Datadog or ClickHouse",
      "Metrics for SLA, accuracy and automation rate",
    ],
    idealFor: "Platform teams supporting many services or onboarding customers often.",
  },
  {
    title: "Technical leadership",
    pitch:
      "A fractional staff engineer or tech lead to make the architecture calls, raise the engineering bar and grow your team.",
    deliverables: [
      "Architecture decisions and technical roadmaps",
      "Engineering practices: testing, code review, CI/CD",
      "Mentoring and onboarding for junior and mid-level engineers",
      "Knowledge sharing across teams",
    ],
    idealFor: "Early-stage teams without a staff engineer, or teams in a transition.",
  },
];

export const caseStudies: readonly CaseStudy[] = [
  {
    title: "A workflow platform for AI agents and human experts",
    context: "Unitary · back-office automation",
    challenge:
      "Every customer brings different procedures and systems, and decisions in insurance and healthcare must be auditable and escalate to people when the AI is unsure.",
    approach:
      "Architected a Temporal-based Workflow Orchestrator. Workflows are execution graphs in our own DSL, customer code runs in isolated workers, and AI agents hand uncertain decisions to human experts.",
    outcome:
      "One platform runs every customer's workflows, with a versioned registry and rollback, replay testing, recovery workflows and a deployment console for onboarding.",
    stack: ["Temporal", "Python", "Go", "Kubernetes", "AWS"],
    links: [{ label: "Article", url: "/writing/orchestrating-ai-agents-across-customers/" }],
  },
  {
    title: "From a standard operating procedure to a running workflow",
    context: "Unitary · WorkflowBuilder",
    challenge:
      "Turning a customer's written procedure into an automated workflow took weeks of engineering for every new process.",
    approach:
      "Designed WorkflowBuilder for regulated domains: Claude skills and agents read the SOP and produce a workflow definition that runs on the orchestrator.",
    outcome:
      "Procedures become workflow definitions through an agent-driven pipeline, with engineers reviewing rather than writing from scratch.",
    stack: ["Claude Code", "Claude Agent SDK", "Temporal"],
    links: [],
  },
  {
    title: "Coding agents that build customer integrations",
    context: "Unitary · connectors and AI-assisted development",
    challenge:
      "Each customer system needed a connector, and connectors kept being rewritten from scratch.",
    approach:
      "Built agents with Claude Code skills and subagents for discovery, design, coding, testing and review, made reliable through context engineering, guardrails and lessons fed back from human reviews.",
    outcome:
      "Connectors are reusable across customers, and the team shares an internal Claude plugin with skills for Python and Go.",
    stack: ["Claude Code", "Python", "Go"],
    links: [
      { label: "Code review article", url: "/writing/ai-code-review-bottleneck/" },
      { label: "Monorepo article", url: "/writing/monorepo-with-coding-agents/" },
    ],
  },
  {
    title: "Content moderation at the scale of millions",
    context: "Unitary · trust and safety",
    challenge:
      "The moderation product had to process millions of images and videos and keep up as volume grew.",
    approach:
      "Redesigned it into a decoupled, event-driven architecture, and built the Virtual Moderator: an LLM and VLM agent with human fallback.",
    outcome:
      "A pipeline that scales with volume, and AI moderation that hands hard cases to people.",
    stack: ["Python", "RabbitMQ", "Kubernetes", "AWS"],
    links: [],
  },
  {
    title: "A KYC product built from scratch",
    context: "Linked Business · FinTech",
    challenge:
      "A young company collecting data from official state sources needed a system architecture and its core KYC product.",
    approach:
      "Designed the architecture from scratch as microservices, led the KYC Report end to end, and worked with ML engineers on automated pipelines for company name matching.",
    outcome:
      "The KYC Report shipped as a core product, name matching became more accurate, and a team of four junior engineers was trained and onboarded.",
    stack: ["Python", "FastAPI", "Celery", "Kubernetes", "Airflow"],
    links: [],
  },
  {
    title: "Workflows as a service for scientific computing",
    context: "NCSR Demokritos · EU research",
    challenge:
      "Scientists needed to run their applications on cloud computing resources without becoming infrastructure experts.",
    approach:
      "Developed the DARE platform, an intermediary between scientific applications and the computing underneath, using Kubernetes, MPI and microservices.",
    outcome:
      "Published in the Journal of Open Source Software and used as the backend for the FAIR4Fusion data platform.",
    stack: ["Python", "Kubernetes", "MPI", "dispel4py"],
    links: [{ label: "Paper", url: "https://joss.theoj.org/papers/10.21105/joss.02664.pdf" }],
  },
];

export const domains: readonly string[] = [
  "Conversational AI and voice",
  "FinTech and KYC",
  "Healthcare",
  "Insurance",
  "Scientific computing",
  "Trust and safety",
];

export const tools: readonly string[] = [
  "AWS",
  "Claude Agent SDK",
  "Claude Code",
  "ClickHouse",
  "Go",
  "Kubernetes",
  "OpenTelemetry",
  "PostgreSQL",
  "Python",
  "RabbitMQ",
  "Temporal",
];

export const process: readonly Step[] = [
  { title: "Intro call", detail: "A free 30-minute call about your system, your team and what you want to achieve." },
  { title: "Proposal", detail: "A written scope, approach and plan, so you know what you get before we start." },
  { title: "Build together", detail: "Hands-on design and implementation alongside your engineers, not slides." },
  { title: "Handover", detail: "Documentation, runbooks and a team that can own what we built." },
];

export const engagements: readonly Engagement[] = [
  {
    title: "Architecture review",
    detail: "A fixed-scope look at your system with written findings and a prioritised plan.",
    bestFor: "Deciding what to build or fix next.",
  },
  {
    title: "Project",
    detail: "I design and build a defined piece of work with your team, from design to production.",
    bestFor: "A platform, pipeline or agent system with a clear goal.",
  },
  {
    title: "Fractional staff engineer",
    detail: "A few days a month of architecture, reviews and mentoring on a retainer.",
    bestFor: "Teams that need senior technical leadership without a full-time hire.",
  },
];
