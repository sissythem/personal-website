---
title: Orchestrating AI agents for many customers on one platform
description: Most of the work in putting AI agents into production for several customers lies outside the model. This is the design of a workflow platform that isolates each customer's execution, shares browser logins between workers and queues access to systems that can serve only one caller at a time.
pubDate: 2026-12-19
tags: [ai-agents, temporal, distributed-systems, python]
draft: false
cover: ../../assets/covers/orchestrating-ai-agents-across-customers.png
coverAlt: "A task passes through a graph of steps: two data collection steps feed a decision step, where an AI model or an agent proposes an answer and passes it to a human when it is not confident, and a router sends the task to one of two action steps, which write the result in code. Beneath the graph, each customer's tasks run on their own workers, browser logins are shared through a store, and a lease with a fencing epoch guards systems that serve one caller."
---

Where a mistake is cheap, an AI agent can be handed a whole business process and left to work through it from start to finish. In regulated industries, however, a wrong decision has to be explained, corrected and sometimes reported, and the same process is therefore usually divided differently. Most of it turns out to be deterministic and repeatable, since finding new cases, logging in to the systems that hold them, gathering the data and recording the outcome follow the same steps every time. That part is better implemented as ordinary software, which can be tested, retried and audited, whereas a model is needed only where a judgement has to be made, and even there its answer has to reach a person whenever it is not confident.

Dividing a process in this way, though, moves most of the difficulty into the software around the model, which now has to run for many customers at once, each with its own code, credentials and systems, on infrastructure they share. Over the past year this was the problem I worked on, as I designed and built a platform on [Temporal](https://docs.temporal.io/workflows) that runs such workflows. This post describes the main decisions behind it: how each customer's execution is isolated, how browser sessions are shared between workers, how access to systems that serve one caller at a time is queued, and how failures are handled.

## A graph of reusable steps instead of a workflow per customer

The difficulty in automating such processes lies less in the judgement than in the deterministic work around it, and in how much that work varies. Every customer has its own systems, some with an API and many without, and its own way of handling the same kind of case. Writing each process as a separate workflow would therefore repeat the same retries, reviews and storage for every customer. I built a single orchestration workflow instead, which runs each customer's process as a graph of reusable steps, such as finding new work, gathering data, deciding and acting on the decision, so that what differs between customers is mostly configuration rather than code.

The graph is also kept apart from its tuning. Which steps exist and how data flows between them changes rarely and with care, whereas prompts, thresholds and timeouts are adjusted all the time, so the two are versioned separately and a threshold can be tuned without touching the structure of the process. A running task keeps the version it started with, which makes it safe to roll out a change while tasks are still in flight.

## A model confined to decision steps

Within this graph, a model appears in one kind of step only. A decision step holds an AI classification, a set of heuristics or an agent, and each of them returns a structured answer with a confidence. If the confidence is below the configured threshold, or the agent reports that it cannot complete the task, the decision is passed to human review, and the task waits for the response for as long as it takes. Since the confidence is reported by the model itself, a sample of automated decisions is sent to human review as well, so that the model's answers can be compared with a reviewer's.

An agentic step has the same shape. The agent is given only what it needs to read and compute, inside a sandbox, and no tool that changes anything outside it. Writing to a customer's system is left to an action step further down the graph, which is plain code acting on a decision that passed the threshold. An agent that checks a request against a written procedure, for instance, proposes a decision with its reasons, while anything written back is done in code. Giving the agent write tools behind an approval would save a step in the graph, but the content of each write would then depend on the model. The split follows my [post on an AI reviewer](/writing/ai-reviewer-allowed-to-merge), where findings come from the model and the outcome is decided in code.

## Isolation of customer execution

Since the platform runs work for many customers on shared infrastructure, the first requirement was that no customer's code, credentials or data ever share an execution environment with another's. Only the coordination of tasks is shared, and it handles references to a customer's data rather than the data itself. A shared pool of workers would be cheaper and simpler to operate, yet the separation between customers would then depend on every task being routed correctly, every time. The cost is capacity, much of which sits idle at any moment, and more infrastructure to provision for each new customer.

Where a customer needs logic of its own, that code ships separately from the platform and is pinned for the life of a task, so that a change to one customer's process needs no release of the platform and every step of a task runs the same version. Building such code into the platform would tie every change to a platform release, whereas fetching the latest version on every run could give two steps of the same task different code.

## Browser sessions without session affinity

Many customers' systems have no API, so some steps drive a browser. A long-lived browser worker per customer that stays logged in is the simplest arrangement, yet it keeps state on the worker, and a worker that dies takes its login with it. I made the browser workers stateless instead, with the session kept as data outside them, so that any browser worker can serve any customer. The cost is a larger fleet, since a browser needs a lot of memory, and some work around every step to carry the session in and out.

Shared sessions raise a new problem when one expires. If twenty steps find an expired session at once, twenty workers try to log in, which can lock the account. Logging in is therefore coordinated so that only one login happens, while the other steps wait for the new session and then carry on.

## Queuing for systems that serve one caller at a time

Shared sessions are sufficient for systems that tolerate concurrent use. Some systems, however, can serve only a fixed number of callers, whatever the number of workers, such as a legacy application that accepts one session at a time or an account that is logged out when it is used twice. Limiting concurrency per worker stops bounding the total once the fleet scales, and serialising whole tasks would let a task waiting hours for a human review block every task behind it.

I chose to serialise only the constrained step, through what distributed systems call a lease: a permission to use a shared resource that is given to one step at a time and has to be handed back, or expire, before the next step can have it. Steps wait for a lease in order of their deadlines, so that the most urgent work goes first.

Most of the design concerns steps that disappear while they hold a lease. A step that fails or is cancelled hands the lease back on its way out, whereas a step that is killed outright hands back nothing, so the platform checks whether each holder is still alive, and every lease also expires after a while, to cover a step that is alive but stuck. Declaring a step dead is itself a guess, since a slow step may still be working. Every lease therefore carries a number that only ever increases, which Martin Kleppmann calls a [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html). A step that was given up for dead cannot hand back a lease that now belongs to its successor, and the resource can turn it away, having already seen a higher number.

A lease guarantees access to a resource, though not to any particular one, which is not enough once several interchangeable resources can do the same work, such as a handful of accounts on the same portal. For these I added resource pools, in the same sense as a pool of database connections: a set of resources that can stand in for each other, each with its own capacity and health. A member that reports a problem is set aside while the work moves to another, a task stays with the member where it started, since its state may now live there, and a member can be taken out of service for maintenance without interrupting the step that is using it. The cost is that every request for a constrained resource has to pass through a single point of coordination.

## Explicit failures and paused tasks

Leases decide how many steps run at once, yet they say nothing about what happens when a step fails. For this purpose, steps report their errors as fatal or non-fatal, and anything unmarked is treated as fatal, so that a bug fails the task quickly instead of being retried until the workers are saturated.

A step that writes to an external system raises a harder question. If its worker dies after the request was sent but before the response arrived, the outcome of the write is unknown, and a retry may submit the same change twice. The author of such a step can therefore mark it to pause the task when the outcome is unknown, and the task then waits until an operator has checked the external system and chosen to retry, skip or fail it. Only the author of a step knows whether it writes, which is why I made pausing opt-in per step. The cost is operator work and a task that waits until someone acts, which is why every pause also expires.

## Tooling for the people who build and run it

A platform of this kind is only as useful as it is easy to build on and to operate, and a large part of my work went into that. Engineers can run a customer's workflow from start to finish on their own machine, on the same engine as in production, and step through their own code as it runs, so that a change is tried before it is deployed rather than after. Operators act on the platform through workflows as well, so that every administrative action is durable and recorded like any other work, and nobody needs direct access to the services underneath. The tooling, and what it changed for the engineers who use it, will be the subject of a follow-up post.

<div class="callout">

## So, agent or software?

The question that shaped this platform was which parts of a process need an agent at all. Logging in, gathering data, queuing for a system and recording the result follow the same steps every time, so ordinary software does them more cheaply and more predictably, and can be tested like any other code. Drawing the boundary there made the platform dependable, but it has a cost of its own. Every deterministic step is code that an engineer writes against one customer's systems and keeps working as those systems change, so each new process starts with engineering work, and a portal that changes its layout breaks a step until someone repairs it. The model's part of a process turned out to be the cheapest to build, and the software around it the most expensive.

That points to a different question: not whether a step needs an agent, but who writes the software for it. An agent working a case can find out how a customer's system behaves, and a sequence of calls that worked can be proposed as a tool, reviewed like any other code, and from then on run as deterministically as anything written by hand. What has to stay in engineers' code is whatever must hold whether or not the agent cooperates: which systems it may reach, which writes need approval, and when a case goes to a person. I will come back to this in a later post.

</div>

## References

- [Temporal workflows](https://docs.temporal.io/workflows), Temporal
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), Martin Kleppmann
