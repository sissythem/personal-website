---
title: Orchestrating AI agents for many customers on one platform
description: Most of the work in putting AI agents into production for several customers lies outside the model. This is the design of a workflow platform that isolates each customer's code, shares browser logins between workers and queues access to systems that can serve only one caller at a time.
pubDate: 2026-12-19
tags: [ai-agents, temporal, distributed-systems, python]
draft: true
cover: ../../assets/covers/orchestrating-ai-agents-across-customers.png
coverAlt: "A task passes through a graph of steps: a data collection step gathers the data, a decision step lets an AI model or an agent propose an answer and passes it to a human when it is not confident, and an action step writes the result in code. Beneath the graph, each customer's code runs on its own workers, browser logins are shared through a store, and a lease with a fencing epoch guards systems that serve one caller."
---

Where a mistake is cheap, an AI agent can be handed a whole business process and left to work through it from start to finish. In regulated industries, however, a wrong decision has to be explained, corrected and sometimes reported, and the same process is therefore usually divided differently. Most of it turns out to be deterministic and repeatable, since finding new cases, logging in to the systems that hold them, gathering the data and recording the outcome follow the same steps every time. That part is better implemented as ordinary software, which can be tested, retried and audited, whereas a model is needed only where a judgement has to be made, and even there its answer has to reach a person whenever it is not confident.

Dividing a process in this way, though, moves most of the difficulty into the software around the model, which now has to run for many customers at once, each with its own code, credentials and systems, on infrastructure they share. Over the past year this was the problem I worked on, as I designed and built a platform on [Temporal](https://docs.temporal.io/workflows) that runs such workflows. The agents making some of its decisions were written by colleagues, so this post concerns the platform around them: how each customer's code is isolated, how browser sessions are shared between workers, how access to constrained systems is leased, and how failures are handled.

## A graph of typed steps instead of a workflow per customer

The first decision concerned how a customer's process is described at all. One workflow per customer, built on a shared library, is the obvious design. However, every customer then carries its own copy of the retry, review and storage logic, and a fix to that logic reaches customers only as each of them upgrades. I built a single orchestration workflow instead, which walks a graph of typed steps defined in YAML:

| Step | Responsible for |
|---|---|
| Trigger | Discovering new tasks on a schedule, by running customer code |
| Data collection | Scraping and gathering the data a decision needs |
| Decision | Answering a question with an AI model, heuristics or an agent, with a human as the fallback |
| Router | Choosing the next step from structured conditions on earlier outputs |
| Action | Acting on the decision in the customer's system |
| Wait and exit | Waiting for an external event, and ending a task with an explicit outcome |

The structure of the graph and its tuning are stored separately. The specification holds which steps exist, what they run and which outputs feed which inputs, whereas the configuration holds prompts, thresholds, timeouts and pools. A field belongs to the specification if changing it alters which data flows where. Keeping the configuration inside the graph would mean one document fewer, yet a threshold could then no longer be tuned without redeploying the structure. Both are published as versions, and a running task reads them once at its start, so it keeps the version it started with.

The cost is expressiveness. A graph of typed steps cannot describe everything a hand-written workflow can, and the clearest gap is fan-out: a task cannot yet start subtasks of its own and wait for them.

## A model confined to decision steps

Within this graph, a model appears in one kind of step only. A decision step holds an AI classification, a set of heuristics or an agent, and each of them returns a structured answer with a confidence. If the confidence is below the configured threshold, or the agent reports that it cannot complete the task, the decision is passed to human review, and the task waits for the response as a durable signal.

An agentic step has the same shape. The agent is given a single tool, which runs code in a managed sandbox, and the agent framework's built-in tools are removed from its tool set, not only left out of an allow-list, with a permission callback refusing anything else as a second layer. Writing to a customer's system is left to an action step further down the graph, which is plain code acting on a decision that passed the threshold. An agent that checks a request against a written procedure, for instance, proposes a decision with its reasons, while anything written back is done in code. Giving the agent write tools behind an approval step would save a step in the graph, but the content of each write would then depend on the model. The split follows my [post on an AI reviewer](/writing/ai-reviewer-allowed-to-merge), where findings come from the model and the outcome is decided in code.

The weak point of this arrangement is that the confidence is reported by the model itself, and the threshold comparison is the whole gate. For this reason, a sample of automated decisions is sent to human review as well, on a separate queue, so that the model's answers can be compared with a reviewer's.

## Isolation of customer code

### A versioned package instead of a checkout

Every step other than a decision runs code written for one customer, which raises the question of how that code reaches the workers. It is delivered as a versioned Python package, published to a package registry together with its lockfile. The configuration names a package and a version, and a worker installs it at run time. Cloning the customer's repository on every run would be simpler, yet it puts the git server on the path of every task, and a branch that moves during a run can give two steps of the same task different code. Baking the packages into worker images would remove the install, but every customer release would then need a platform release.

Installing at run time has a cost of its own, which appeared as soon as many tasks started together: each activity building its own environment meant a burst of concurrent installs of the same version. One environment is now shared per package version, built once under a file lock and published with an atomic marker file, so that a crash during the install leaves nothing half-built and the next activity starts it again.

### Per-customer queues without a shared fallback

Delivering the code safely is only half of the isolation, since it also matters where the code runs. Every fleet that runs customer code polls a task queue named after the customer, and I deliberately left no shared fleet to fall back to. A step whose customer cannot be determined fails without retrying, and a worker without a customer name refuses to start. A fallback to a shared queue would keep tasks moving when the configuration is wrong, but it would run one customer's code next to another's, which the per-customer queues are there to prevent. The fleets that do not run customer code, such as orchestration and human review, remain shared, and every step runs as a separate process, so a crash in customer code ends only that process. The cost is a fleet per customer and per kind of step, much of which is idle at any moment, which is why the fleets scale on the depth of their queues.

### Secrets and data kept with the customer

Separate workers would achieve little if they shared credentials. Each customer's secrets are therefore mounted only on that customer's workers, and a step reads them from its environment instead of fetching them from a service that holds every customer's credentials. Only secret names travel through the orchestrator, and every line of step output is redacted against the values the step was given before it is logged. The cost is operational: a changed secret reaches a step only once it has been synced to that customer's workers.

Temporal keeps the arguments and results of every activity in the workflow history, which makes the history a place where customer data could accumulate without anyone deciding that it should. Step outputs are therefore exchanged through a key-value store with a time-to-live, keyed by customer and task, the durable record is kept in object storage under a per-customer prefix, and only references are passed through Temporal.

## Browser sessions without session affinity

Many customers' systems have no API, so some steps drive a browser with Playwright. A long-lived browser worker per customer that stays logged in is the simplest arrangement, yet it brings back a stateful fleet per customer, and a dead worker takes its login with it. A remote browser service would take the state out of the workers, but it adds another service to the path of every step.

I made the browser workers stateless instead, with the session stored as data. Playwright's [storage state](https://playwright.dev/docs/auth), meaning its cookies and local storage, is saved to the key-value store after each step with a time-to-live and restored before the next one, so any browser worker can serve any customer. Since a browser needs a lot of memory, a browser worker runs one step at a time, and the cost is a larger fleet with a save and a restore around every step.

Shared sessions raise a new problem when one expires. If twenty steps find an expired session at once, twenty workers try to log in, which can lock the account. Logging in is therefore a separate phase, run under a distributed lock taken with an atomic set-if-absent with an expiry. One worker logs in and saves the session, while the others poll for it with backoff and then run their own steps concurrently, without the lock. The lock expires by itself if its holder dies.

## Leases for systems that serve one caller at a time

Shared sessions are sufficient for systems that tolerate concurrent use. Some systems, however, can serve only a fixed number of callers, whatever the number of workers, such as a system that accepts one session at a time or an account that is logged out when it is used twice. Limiting concurrency per worker stops bounding the total once the fleet scales. Running a single worker for the step fails differently, because queued activities expire on their schedule-to-start timeout, which Temporal does not retry. Serialising whole tasks would work, yet a task waiting hours for a human review would then block every task behind it.

I chose to serialise only the constrained step, through a long-lived lease workflow per resource. A step that needs the resource signals the lease workflow with signal-with-start, which creates it on first use, and then waits for a grant as a durable [signal](https://docs.temporal.io/sending-messages), which can wait indefinitely without expiring. Only a holder schedules the step's activity. Waiting steps are served in order of deadline, derived from each task's service-level target and its age, so a task that is re-admitted keeps its place.

Most of the design concerns holders that disappear. A step that fails or is cancelled releases its grant in a `finally` block. A workflow that is terminated or times out runs no code at all, so while the queue is blocked the lease workflow asks the server whether each holder's exact run is still running. A time-to-live on each grant is the last resort for a holder that is alive but stuck. Since a holder declared dead may in fact still be working, every grant carries a strictly increasing epoch, a [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) in Martin Kleppmann's terms. A release has to match the epoch, so a late holder cannot release its successor's grant, and the epoch is passed on to the step, so that the system it calls can refuse a request carrying an older epoch than one it has already served.

A lease grants a slot, not a named resource, which proved insufficient once a customer had several accounts or machines. Separate leases per account would keep the mechanism unchanged, yet a step could then not ask for whichever account is free, and an account that is failing would keep receiving work. Pools therefore extend the lease to named members, each with its own capacity and health. A step asks for a specific member or for any of them, and a member that reports itself unavailable is set aside for a few minutes while the step is queued for another, a limited number of times. The cost of leases and pools is a single coordination point per resource: if a lease workflow is unavailable, its steps wait, and the wait is detected through queue metrics.

## Explicit failures and paused tasks

Leases decide how many steps run at once, yet they say nothing about what happens when a step fails. For this purpose, customer code reports its errors as fatal or non-fatal, and anything unmarked is treated as fatal, so that a bug fails the task quickly instead of being retried until the workers are saturated.

A step that writes to an external system raises a harder question. If its worker dies after the request was sent but before the response arrived, the outcome of the write is unknown, and a retry may submit the approval twice. The author of such a step can mark it to pause the task when the outcome is unknown, and the task then pauses until an operator has checked the external system and chosen to retry, skip or fail it. Only the author of a step knows whether it writes, which is why I made pausing opt-in per step. The cost is operator work and a task that waits until someone acts, so every pause expires, which also keeps an unattended task from pinning an old worker version.

## Operations through workflows

Running all of this also requires tooling, so the platform comes with a command-line tool for local development and operations. The administrative commands do not act directly: each starts a workflow on a dedicated worker that holds the credentials for storage and the other services, so an operator needs access only to the orchestrator, and every operation is recorded in its workflow's history. The tooling will be the subject of a follow-up post.

## The limits of the design

Isolation is built from separate workers, processes and credentials rather than a sandbox around each step, so it holds only as far as each customer's configuration is correct. The production figures of the platform, meanwhile, are not mine to publish.

<div class="callout">

## So, where does the agent go?

In this design an agent answers inside one step of a graph, and the logins, queues, writes and questions to a person are handled by the steps around it. What I do not yet know is how much of this structure carries over to an agent that works through a whole task by itself, splitting it into subtasks and asking a person along the way, instead of answering one step that the graph has prepared for it.

</div>

## References

- [Temporal workflows](https://docs.temporal.io/workflows) and [sending messages](https://docs.temporal.io/sending-messages), Temporal
- [Authentication and storage state](https://playwright.dev/docs/auth), Playwright
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), Martin Kleppmann
