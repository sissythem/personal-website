---
title: Orchestrating AI agents for many customers on one platform
description: Most of the work in putting AI agents into production for several customers lies outside the model. This is the design of a workflow platform that isolates each customer's execution, shares browser logins between workers and queues access to systems that can serve only one caller at a time.
pubDate: 2026-12-19
tags: [ai-agents, temporal, distributed-systems, python]
draft: true
cover: ../../assets/covers/orchestrating-ai-agents-across-customers.png
coverAlt: "A task passes through a graph of steps: two data collection steps feed a decision step, where an AI model or an agent proposes an answer and passes it to a human when it is not confident, and a router sends the task to one of two action steps, which write the result in code. Beneath the graph, each customer's tasks run on their own workers, browser logins are shared through a store, and a lease with a fencing epoch guards systems that serve one caller."
---

Where a mistake is cheap, an AI agent can be handed a whole business process and left to work through it from start to finish. In regulated industries, however, a wrong decision has to be explained, corrected and sometimes reported, and the same process is therefore usually divided differently. Most of it turns out to be deterministic and repeatable, since finding new cases, logging in to the systems that hold them, gathering the data and recording the outcome follow the same steps every time. That part is better implemented as ordinary software, which can be tested, retried and audited, whereas a model is needed only where a judgement has to be made, and even there its answer has to reach a person whenever it is not confident.

Dividing a process in this way, though, moves most of the difficulty into the software around the model, which now has to run for many customers at once, each with its own code, credentials and systems, on infrastructure they share. Over the past year this was the problem I worked on, as I designed and built a platform on [Temporal](https://docs.temporal.io/workflows) that runs such workflows. This post describes the main decisions behind it: how each customer's execution is isolated, how browser sessions are shared between workers, how access to systems that serve one caller at a time is queued, and how failures are handled.

## A graph of typed steps instead of a workflow per customer

The difficulty in automating such processes lies less in the judgement than in the deterministic work around it, and in how much that work varies. Every customer has its own systems, some with an API and many without, and its own way of handling the same kind of case. Writing each process as a separate workflow would therefore repeat the same retries, reviews and storage for every customer. I built a single orchestration workflow instead, which walks a graph of typed steps defined in YAML, so that what differs between customers is expressed in the graph and its configuration:

| Step | Responsible for |
|---|---|
| Trigger | Discovering new tasks on a schedule |
| Data collection | Scraping and gathering the data a decision needs |
| Decision | Answering a question with an AI model, heuristics or an agent, with a human as the fallback |
| Router | Choosing the next step from structured conditions on earlier outputs |
| Action | Acting on the decision in the customer's system |
| Wait and exit | Waiting for an external event, and ending a task with an explicit outcome |

These steps are building blocks, not a fixed sequence, and a graph combines them in whatever shape a process needs. Several collection steps can feed one decision, a decision can itself chain heuristics, models and agents, a router can send a task down different branches to different actions, and a task can wait for an external event before it continues. The one constraint is that the graph contains no cycles.

The graph is also kept apart from its tuning. Which steps exist and how data flows between them changes rarely and with care, whereas prompts, thresholds and timeouts are adjusted all the time, so the two are versioned separately and a threshold can be tuned without touching the structure of the process. A running task keeps the version it started with, which makes it safe to roll out a change while tasks are still in flight.

## A model confined to decision steps

Within this graph, a model appears in one kind of step only. A decision step holds an AI classification, a set of heuristics or an agent, and each of them returns a structured answer with a confidence. If the confidence is below the configured threshold, or the agent reports that it cannot complete the task, the decision is passed to human review, and the task waits for the response for as long as it takes.

An agentic step has the same shape. The agent is given only what it needs to read and compute, inside a sandbox, and no tool that changes anything outside it. Writing to a customer's system is left to an action step further down the graph, which is plain code acting on a decision that passed the threshold. An agent that checks a request against a written procedure, for instance, proposes a decision with its reasons, while anything written back is done in code. Giving the agent write tools behind an approval would save a step in the graph, but the content of each write would then depend on the model. The split follows my [post on an AI reviewer](/writing/ai-reviewer-allowed-to-merge), where findings come from the model and the outcome is decided in code.

Since the confidence is reported by the model itself, a sample of automated decisions is sent to human review as well, so that the model's answers can be compared with a reviewer's.

## Isolation of customer execution

### Dedicated execution per customer

Since the platform runs work for many customers on shared infrastructure, the first requirement was that one customer's tasks never execute alongside another's. Every step that touches a customer's systems or data therefore runs on workers dedicated to that customer, and only the coordination of tasks is shared. A shared pool of workers would be cheaper and simpler to operate, yet the separation between customers would then depend on every task being routed correctly, every time. Dedicated workers cost capacity, much of which is idle at any moment, which is why they scale with demand.

### Custom logic as a versioned package

The graph and its configuration describe what a workflow does, and where a step needs logic of its own, the platform offers the flexibility to run custom code. Such code is delivered as a versioned package and installed when a step runs, so that a change to one workflow needs no release of the platform and every step of a task runs the same version. Fetching the code from a repository on every run would be simpler, yet a branch that moves during a run could give two steps of the same task different code, while building it into the platform's images would tie every change to a platform release. The cost is the installation itself, which is therefore shared between all the steps that need the same version.

### Secrets and data kept with the customer

Dedicated workers would achieve little if credentials and data still crossed between customers. Each customer's credentials are therefore available only where that customer's work runs, and its data stays in storage scoped to it, while the orchestration that coordinates every customer sees references to that data rather than the data itself. Keeping everything in one place would be simpler to build and to inspect, yet a single mistake could then expose every customer at once. The cost is more infrastructure to provision for each new customer.

## Browser sessions without session affinity

Many customers' systems have no API, so some steps drive a browser with Playwright. A long-lived browser worker per customer that stays logged in is the simplest arrangement, yet it keeps state on the worker, and a worker that dies takes its login with it. A remote browser service would take the state out of the workers, but it adds another service to the path of every step.

I made the browser workers stateless instead, with the session stored as data. Playwright's [storage state](https://playwright.dev/docs/auth), meaning its cookies and local storage, is saved to a shared store after each step and restored before the next one, so any browser worker can serve any customer. Since a browser needs a lot of memory, a browser worker runs one step at a time, and the cost is a larger fleet with a save and a restore around every step.

Shared sessions raise a new problem when one expires. If twenty steps find an expired session at once, twenty workers try to log in, which can lock the account. Logging in is therefore a separate phase, run under a short-lived distributed lock. One worker logs in and saves the session, while the others wait for it to appear and then carry on concurrently, and the lock expires by itself if its holder dies.

## Queuing for systems that serve one caller at a time

Shared sessions are sufficient for systems that tolerate concurrent use. Some systems, however, can serve only a fixed number of callers, whatever the number of workers, such as a system that accepts one session at a time or an account that is logged out when it is used twice. Limiting concurrency per worker stops bounding the total once the fleet scales, and running a single worker for the step only moves the problem, since work queued behind it can time out before it starts. Serialising whole tasks would work, yet a task waiting hours for a human review would then block every task behind it.

I chose to serialise only the constrained step, through what distributed systems call a lease: a permission to use a shared resource that is given to one step at a time and has to be handed back, or expire, before the next step can have it. Each constrained resource has a long-lived workflow acting as its gatekeeper, which keeps a queue of the steps that want the resource. A step asks the gatekeeper for access and waits, for as long as necessary, and runs only once access has been granted. Waiting steps are served in order of deadline, taken from each task's service-level target, so that the most urgent work goes first.

Most of the design concerns steps that disappear while they hold a lease. A step that fails or is cancelled hands the lease back on its way out, whereas a step that is killed outright hands back nothing, so the gatekeeper asks the workflow engine whether each holder is still alive, and every lease also expires after a while, to cover a step that is alive but stuck. Declaring a step dead is itself a guess, since a slow step may still be working. Every lease therefore carries a number that only ever increases, which Martin Kleppmann calls a [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html). A step that was given up for dead cannot hand back a lease that now belongs to its successor, and the system it calls can turn it away, having already seen a higher number.

A lease guarantees access to a resource, though not to any particular one, which is not enough once several interchangeable resources can do the same work. Some processes live in legacy desktop applications with no API or web interface, so they are automated through a set of Windows desktops, each of which accepts a single session at a time, while others run through a handful of accounts on the same portal. For these I added resource pools, in the same sense as a pool of database connections: a named set of resources that can stand in for each other, each with its own capacity and health, whether accounts declared in configuration or desktops discovered from a live registry. A step can ask the pool for a particular member or for any free one, a member that reports a problem is set aside while the work moves to another, and a task stays with the member where it started, since its state may now live there. The fencing token travels with the lease to the desktop itself, so a desktop that has already served a newer step turns away a stale one.

Desktops also need maintenance, which a pool has to allow without interrupting work in progress. An operator can drain a desktop, so that it receives no new work and is released once its current step finishes, or take it over for a while to repair it by hand, and in neither case is a running step interrupted. The cost of leases and pools is a gatekeeper per resource, through which every request for that resource has to pass.

## Explicit failures and paused tasks

Leases decide how many steps run at once, yet they say nothing about what happens when a step fails. For this purpose, steps report their errors as fatal or non-fatal, and anything unmarked is treated as fatal, so that a bug fails the task quickly instead of being retried until the workers are saturated.

A step that writes to an external system raises a harder question. If its worker dies after the request was sent but before the response arrived, the outcome of the write is unknown, and a retry may submit the same change twice. The author of such a step can therefore mark it to pause the task when the outcome is unknown, and the task then waits until an operator has checked the external system and chosen to retry, skip or fail it. Only the author of a step knows whether it writes, which is why I made pausing opt-in per step. The cost is operator work and a task that waits until someone acts, which is why every pause also expires.

## Operations through workflows

Running all of this also requires tooling, both for engineers building workflows and for operators running them. Administrative actions on the platform run as workflows themselves, so that they are durable and recorded like any other work, and an operator never needs direct access to the services underneath. The tooling will be the subject of a follow-up post.

<div class="callout">

## So, where does the agent go?

The question that shaped this platform was which parts of a process need an agent at all. Logging in, gathering data, queuing for a system and recording the result follow the same steps every time, so ordinary software does them more cheaply and more predictably, and can be tested like any other code. An agent is worth its cost only where a case calls for a judgement that no rule captures. Once that boundary is drawn, most of the work lies in the software around the agent, which gives it the right data, checks its answer against a threshold and hands the case to a person when it is unsure. For this reason, I would start any automation of this kind by asking, step by step, whether that step really needs an agent, and expect the answer to be no for most of them.

</div>

## References

- [Temporal workflows](https://docs.temporal.io/workflows) and [sending messages](https://docs.temporal.io/sending-messages), Temporal
- [Authentication and storage state](https://playwright.dev/docs/auth), Playwright
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), Martin Kleppmann
