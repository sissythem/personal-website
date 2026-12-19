---
title: Orchestrating AI agents for many customers on one platform
description: Most of the work in putting AI agents into production for several customers lies outside the model. This is the design of a workflow platform that isolates each customer's code, shares browser logins between workers and queues access to systems that can serve only one caller at a time.
pubDate: 2026-12-19
tags: [ai-agents, temporal, distributed-systems, python]
draft: true
cover: ../../assets/covers/orchestrating-ai-agents-across-customers.png
coverAlt: "A task passes through a graph of steps: a data collection step gathers the data, a decision step lets an AI model or an agent propose an answer and passes it to a human when it is not confident, and an action step writes the result in code. Beneath the graph, each customer's code runs on its own workers, browser logins are shared through a store, and a lease with a fencing epoch guards systems that serve one caller."
---

Automating a business process with AI agents involves less model than it first appears. Most of a typical workflow is deterministic and repeatable: finding new cases, logging in to the systems that hold them, gathering the data and recording the outcome. That part is better implemented as ordinary software, which can be tested, retried and audited, while a model is needed only where a judgement has to be made, and even there its answer has to reach a person when it is not confident. Both parts then have to work for many customers at once, each with its own code, credentials and systems, on infrastructure they share.

I designed and built a platform on [Temporal](https://docs.temporal.io/workflows) that runs this kind of work. Some of its workloads are handled by AI agents, which were written by colleagues; the platform they run on, with its isolation, browser sessions, leases and failure handling, is the part I built.

## A graph of typed steps instead of a workflow per customer

The obvious design is one workflow per customer, built on a shared library. However, every customer then carries its own copy of the retry, review and storage logic, and a fix to that logic reaches customers only as each of them upgrades. I built a single orchestration workflow instead, which walks a graph of typed steps defined in YAML:

| Step | Responsible for |
|---|---|
| Trigger | Discovering new tasks on a schedule, by running customer code |
| Data collection | Scraping and gathering the data a decision needs |
| Decision | Answering a question with an AI model, heuristics or an agent, with a human as the fallback |
| Router | Choosing the next step from structured conditions on earlier outputs |
| Action | Acting on the decision in the customer's system |
| Wait and exit | Waiting for an external event, and ending a task with an explicit outcome |

The structure of the graph and its tuning are stored separately. The specification holds which steps exist, what they run and which outputs feed which inputs, whereas the configuration holds prompts, thresholds, timeouts and pools. A field belongs to the specification if changing it alters which data flows where, and a change to the specification is treated as a breaking change. Keeping the configuration inside the graph would mean one document fewer, yet a threshold could then no longer be tuned without redeploying the structure. Both are published as versions to a registry that accepts only strictly increasing semantic versions, and a running task reads them once, through an activity, so the version it started with is recorded in its history. As a result, rolling back a configuration only moves a pointer.

The cost is expressiveness. A graph of typed steps cannot describe everything a hand-written workflow can, and the clearest gap is fan-out: a task cannot yet start subtasks of its own and wait for them.

## A model confined to decision steps

A model appears in one kind of step only. A decision step holds an AI classification, a set of heuristics or an agent, and each of them returns a structured answer with a confidence. If the confidence is below the configured threshold, or the agent reports that it cannot complete the task, the decision is passed to human review, and the task waits for the response as a durable signal.

An agentic step has the same shape. The agent is given a single tool, which runs code in a managed sandbox, and the agent framework's built-in tools are removed from its tool set, not only left out of an allow-list, with a permission callback refusing anything else as a second layer. Writing to a customer's system is left to an action step further down the graph, which is plain code acting on a decision that passed the threshold. An agent that checks a request against a written procedure, for instance, proposes a decision with its reasons, while anything written back is done in code. Giving the agent write tools behind an approval step would save a step in the graph, but the content of each write would then depend on the model. The split follows my [post on an AI reviewer](/writing/ai-reviewer-allowed-to-merge), where findings come from the model and the outcome is decided in code.

The weak point of this arrangement is that the confidence is reported by the model itself, and the threshold comparison is the whole gate. For this reason, a sample of automated decisions is sent to human review as well, on a separate queue, so that the model's answers can be compared with a reviewer's.

## Isolation of customer code

### A versioned package instead of a checkout

Customer code is a versioned Python package, published to a package registry together with its lockfile. The configuration names a package and a version, and a worker installs it at run time. Cloning the customer's repository on every run would be simpler, yet it puts the git server on the path of every task, and a branch that moves during a run can give two steps of the same task different code. Baking the packages into worker images would remove the install, but every customer release would then need a platform release.

Installing at run time has a cost of its own, which appeared as soon as many tasks started together: each activity building its own environment meant a burst of concurrent installs of the same version. One environment is now shared per package version, built once under a file lock and published with an atomic marker file, so that a crash during the install leaves nothing half-built and the next activity starts it again. A rollback to an older version pays for one cold install.

### Per-customer queues without a shared fallback

Every fleet that runs customer code polls a task queue named after the customer, and I deliberately left no shared fleet to fall back to. A step whose customer cannot be determined fails without retrying, and a worker without a customer name refuses to start. A fallback to a shared queue would keep tasks moving when the configuration is wrong, but it would run one customer's code next to another's, which the per-customer queues are there to prevent. The fleets that do not run customer code, such as orchestration and human review, remain shared, and every step runs as a separate process, so a crash in customer code ends only that process. The cost is a fleet per customer and per kind of step, much of which is idle at any moment, which is why the fleets scale on the depth of their queues.

### Secrets and data kept with the customer

Each customer's secrets are mounted only on that customer's workers, and a step reads them from its environment instead of fetching them from a service that holds every customer's credentials. Only secret names travel through the orchestrator, and every line of step output is redacted against the values the step was given before it is logged. The package registry follows the same rule, since each customer's workers hold a token that reads only that customer's packages and the shared libraries. The cost is operational: a changed secret reaches a step only once it has been synced to that customer's workers.

Temporal keeps the arguments and results of every activity in the workflow history, which makes the history a place where customer data could accumulate without anyone deciding that it should. Step outputs are therefore exchanged through a key-value store with a time-to-live, keyed by customer and task, the durable record is kept in object storage under a per-customer prefix, and only references are passed through Temporal.

## Browser sessions without session affinity

Many customers' systems have no API, so some steps drive a browser with Playwright. A long-lived browser worker per customer that stays logged in is the simplest arrangement, yet it brings back a stateful fleet per customer, and a dead worker takes its login with it. A remote browser service would take the state out of the workers, but it adds another service to the path of every step.

I made the browser workers stateless instead, with the session stored as data. Playwright's [storage state](https://playwright.dev/docs/auth), meaning its cookies and local storage, is saved to the key-value store after each step with a time-to-live and restored before the next one, so any browser worker can serve any customer. Since a browser needs a lot of memory, a browser worker runs one step at a time, and the cost is a larger fleet with a save and a restore around every step.

Shared sessions raise a new problem when one expires. If twenty steps find an expired session at once, twenty workers try to log in, which can lock the account. Logging in is therefore a separate phase, run under a distributed lock taken with an atomic set-if-absent with an expiry. One worker logs in and saves the session, while the others poll for it with backoff and then run their own steps concurrently, without the lock. The lock expires by itself if its holder dies. When several accounts can serve the same customer, sessions and locks are kept per account, so a login on one account does not hold up another.

## Leases for systems that serve one caller at a time

Some systems can serve only a fixed number of callers, whatever the number of workers, such as a system that accepts one session at a time or an account that is logged out when it is used twice. Limiting concurrency per worker no longer bounds the total once the fleet scales, since ten replicas mean ten sessions. Running a single worker for the step fails differently, because queued activities expire on their schedule-to-start timeout, which Temporal does not retry. Serialising whole tasks would work, yet a task waiting hours for a human review would then block every task behind it.

I chose to serialise only the constrained step, through a long-lived lease workflow per resource. A step that needs the resource signals the lease workflow with signal-with-start, which creates it on first use, and then waits for a grant as a durable [signal](https://docs.temporal.io/sending-messages), which can wait indefinitely without expiring. Only a holder schedules the step's activity. Waiting steps are served in order of deadline, derived from each task's service-level target and its age, so a task that is re-admitted keeps its place.

Most of the design concerns holders that disappear. A step that fails or is cancelled releases its grant in a `finally` block. A workflow that is terminated or times out runs no code at all, so while the queue is blocked the lease workflow asks the server whether each holder's exact run is still running. A time-to-live on each grant, derived from the step's own time budget, is the last resort for a holder that is alive but stuck. Since a holder declared dead may in fact still be working, every grant carries a strictly increasing epoch, a [fencing token](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) in Martin Kleppmann's terms. A release has to match the epoch, so a late holder cannot release its successor's grant, and the epoch is passed on to the step, so that the system it calls can refuse a request carrying an older epoch than one it has already served.

A lease grants a slot, not a named resource, which proved insufficient once a customer had several accounts or machines. Separate leases per account would keep the mechanism unchanged, yet a step could then not ask for whichever account is free, and an account that is failing would keep receiving work. Pools therefore extend the lease to named members, each with its own capacity and health. A step asks for a specific member or for any of them, and a member that reports itself unavailable is set aside for a few minutes while the step is queued for another, a limited number of times. A task also stays bound to the member where its work started, since its data may now be there. The cost of leases and pools is a single coordination point per resource: if a lease workflow is unavailable, its steps wait, and the wait is detected through queue metrics. These workflows also outlive any single release of the workers, so they periodically continue as new runs on the current code.

## Explicit failures and paused tasks

Customer code reports its errors as fatal or non-fatal, and anything unmarked is treated as fatal, so that a bug fails the task quickly instead of being retried until the workers are saturated. Code activities send heartbeats, which means a worker that dies is noticed within minutes, and workers drain their running steps when the fleet scales in.

A step that writes to an external system raises a harder question. If its worker dies after the request was sent but before the response arrived, the outcome of the write is unknown, and a retry may submit the approval twice. The author of such a step can mark it to pause the task when the outcome is unknown, and the task then pauses until an operator has checked the external system and chosen to retry, skip or fail it. Only the author of a step knows whether it writes, which is why I made pausing opt-in per step. The cost is operator work and a task that waits until someone acts, so every pause expires, which also keeps an unattended task from pinning an old worker version.

## Operations through workflows

The platform comes with a command-line tool for local development and for operations. The administrative commands do not act directly: each starts a workflow on a dedicated worker that holds the credentials for storage and the other services, so an operator needs access only to the orchestrator, and every operation is recorded in its workflow's history. The tooling will be the subject of a follow-up post.

## The limits of the design

Isolation is built from separate workers, processes and credentials, not from a sandbox around each step, so it holds only as far as each customer's configuration is correct. The sample of automated decisions measures the model's confidence without replacing it, and each lease or pool remains a single point of coordination. The production figures of the platform are not mine to publish.

<div class="callout">

## So, where does the agent go?

In this design an agent answers inside one step of a graph, and the logins, queues, writes and questions to a person are handled by the steps around it. What I do not yet know is how much of this structure carries over to an agent that works through a whole task by itself, splitting it into subtasks and asking a person along the way, instead of answering one step that the graph has prepared for it.

</div>

## References

- [Temporal workflows](https://docs.temporal.io/workflows) and [sending messages](https://docs.temporal.io/sending-messages), Temporal
- [Authentication and storage state](https://playwright.dev/docs/auth), Playwright
- [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html), Martin Kleppmann
