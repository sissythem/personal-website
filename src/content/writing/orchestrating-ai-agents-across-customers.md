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

Dividing a process this way moves most of the difficulty into the software around the model, which has to run for many customers at once, each with its own code, credentials and systems, on infrastructure they share. Over the past year this was the problem I worked on, as I led the design of a platform on [Temporal](https://docs.temporal.io/workflows) that runs such workflows. This post describes the main decisions behind it: how each customer's execution is isolated, how browser sessions are shared between workers, how access to systems that serve one caller at a time is queued, and how failures are handled.

## Durable execution underneath

Temporal provides the part of the problem that every workflow shares. It records each workflow's progress as a history of events, and when a worker dies, another worker replays that history and continues from the same point without repeating the calls that had already completed. A task can therefore wait days for a human review and survive restarts in the meantime, while the platform holds none of that state itself. Calls to the outside world run as activities with their own timeouts and retry policies, so retries are declared rather than written by hand. The price is that workflow code has to be deterministic, since replay works only if the same history produces the same sequence of commands. Every model call, browser step and network request therefore runs in an activity, and any change to the logic of a workflow that is still running has to be versioned with care. What Temporal does not provide is the subject of the rest of this post: keeping customers apart, sharing logins between workers and queuing for systems that serve one caller at a time.

## A graph of reusable steps instead of a workflow per customer

Every customer has its own systems, some with an API and many without, and its own way of handling the same kind of case. A separate workflow per process would repeat the same retries, reviews and storage for each of them. Instead, a single orchestration workflow runs each customer's process as a graph of reusable steps, such as finding new work, gathering data, deciding and acting on the decision, so that what differs between customers is mostly configuration rather than code.

The structure of a graph changes rarely and with care, whereas prompts, thresholds and timeouts are adjusted all the time. The two are versioned separately, so a threshold can be tuned without touching the process itself, and a running task keeps the version it started with, which makes it safe to roll out a change while tasks are still in flight.

## A model confined to decision steps

A decision step holds an AI classification, a set of heuristics or an agent, and each of them returns a structured answer with a confidence. Below the configured threshold, or when the agent reports that it cannot complete the task, the decision goes to human review, and the task waits for the response for as long as it takes. Since the confidence is reported by the model itself, a sample of automated decisions is reviewed as well, so that the model's answers can be compared with a reviewer's.

An agent is given only what it needs to read and compute, inside a sandbox, and no tool that changes anything outside it. Writing to a customer's system is left to an action step further down the graph, implemented in plain code and acting only on a decision that passed the threshold. An agent that checks a request against a written procedure, for instance, proposes a decision with its reasons, while anything written back is done in code. Write tools behind an approval would save a step in the graph, but the content of each write would then depend on the model. The split follows my [post on an AI reviewer](/writing/ai-reviewer-allowed-to-merge), where findings come from the model and the outcome is decided in code.

## Isolation of customer execution

The first requirement was that no customer's code, credentials or data ever share an execution environment with another's. Only the coordination of tasks is shared, and it handles references to a customer's data rather than the data itself. A shared pool of workers would be cheaper to run, but the separation between customers would then depend on every task being routed correctly, every time. Dedicated execution leaves capacity idle and adds infrastructure for each new customer, which I think is the right price when the customers are regulated.

Where a customer needs logic of its own, that code ships separately from the platform and is pinned for the life of a task. A change to one customer's process then needs no release of the platform, and every step of a task runs the same version, which would not hold if each step fetched the latest code when it ran.

## Browser sessions without session affinity

Many customers' systems have no API, so some steps drive a browser. A browser worker per customer that stays logged in is the simplest arrangement, until the worker dies and takes its login with it. The browser workers are stateless instead, with the session kept as data outside them, so that any browser worker can serve any customer. Browsers need a lot of memory, so the fleet is larger, and every step has to carry the session in and out.

Expired sessions are where this gets harder. If twenty steps find an expired session at once, twenty workers try to log in, and a portal that sees twenty logins in a row can lock the account. Logging in is coordinated so that only one login happens, while the other steps wait for the new session and then carry on.

## Queuing for systems that serve one caller at a time

Some systems can serve only a fixed number of callers, whatever the number of workers: a legacy application that accepts one session at a time, or an account that is logged out when it is used twice. A concurrency limit per worker stops bounding the total once the fleet scales, and serialising whole tasks would let a task waiting hours for a human review block every task behind it.

I chose to serialise only the constrained step, through what distributed systems call a lease: a permission to use a shared resource that is given to one step at a time and has to be handed back, or expire, before the next step can have it. Steps wait for a lease in order of their deadlines, so the most urgent work goes first.

Most of the design concerns steps that disappear while they hold a lease. A step that fails or is cancelled hands the lease back on its way out, whereas a step that is killed outright hands back nothing. The platform therefore checks whether each holder is still alive, and every lease also expires after a while, to cover a step that is alive but stuck. Declaring a step dead is itself a guess, since a slow step may still be working, so every lease carries a number that only ever increases, which Martin Kleppmann calls a [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html). A step that was given up for dead cannot hand back a lease that now belongs to its successor, and the resource can turn it away, having already seen a higher number.

A lease grants access to a resource but not to a particular one, which stops being enough when several accounts on the same portal can do the same work. For these I added resource pools, in the same sense as a pool of database connections: a set of resources that can stand in for each other, each with its own capacity and health. A member that reports a problem is set aside while the work moves to another, and a member can be taken out of service for maintenance without interrupting the step that is using it. A task, however, stays with the member where it started, because some applications show a record only to the account that picked it up. In exchange, every request for a constrained resource passes through a single point of coordination.

## Explicit failures and paused tasks

Silent behaviour is hard to notice in a platform like this. At one customer, a threshold label that quietly fell back to a default sent every decision to human review, and nothing reported it. Errors are explicit for that reason: steps report them as fatal or non-fatal, and anything unmarked is treated as fatal, so that a bug fails the task quickly instead of being retried until the workers are saturated.

A step that writes to an external system raises a harder question. If its worker dies after the request was sent but before the response arrived, the outcome of the write is unknown, and a retry may submit the same change twice. The author of such a step can mark it to pause the task when the outcome is unknown, and the task then waits until an operator has checked the external system and chosen to retry, skip or fail it. Only the author of a step knows whether it writes, which is why pausing is opt-in per step. Every pause also expires, since a task cannot wait for an operator indefinitely.

## Tooling for engineers and operators

Engineers can run a customer's workflow from start to finish on their own machine, on the same engine as in production, and step through their own code as it runs, so that a change is tried before it is deployed rather than after. Operators act on the platform through workflows as well: every administrative action is durable and recorded like any other work, and nobody needs direct access to the services underneath. The tooling, and what it changed for the engineers who use it, will be the subject of a follow-up post.

## Where the design stops

The confidence that decides whether a case reaches a reviewer is reported by the model, and sampling shows how far it can be trusted only after the decisions have been made. Dedicated execution keeps capacity idle that a shared pool would use. A pause after an uncertain write is safe only if an operator acts on it, and until someone does, the task waits.

<div class="callout">

## Who writes the deterministic part

Keeping the model inside decision steps made the platform dependable, and in a regulated setting I would draw the same boundary again. However, it leaves engineers writing and maintaining the deterministic part for every customer, and a portal that changes its layout breaks a step until someone repairs it. I am now pushing for a different arrangement, in which a workflow is described as a written policy and agents work through it, while the connectors to customer systems stay deterministic. An agent working a case can find out how a system behaves, and a sequence of calls that worked can be proposed as a tool, reviewed like any other code and run deterministically from then on. What stays in engineers' code is whatever must hold whether or not the agent cooperates: which systems an agent may reach, which writes need approval and when a case goes to a reviewer. I will come back to this in a later post.

</div>

## References

- [Temporal workflows](https://docs.temporal.io/workflows), Temporal
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), Martin Kleppmann
