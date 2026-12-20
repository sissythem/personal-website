---
title: The tooling around a workflow platform, for engineers and coding agents
description: A workflow platform is only as fast to build on as the tools for running, testing and repairing work on it. This is the design of the developer and operator tooling around my workflow platform, built so that a coding agent can use it as well as an engineer.
seoDescription: "Developer and operator tooling for a workflow platform, built for engineers and coding agents: local runs that match production, JSON output, safe repair."
pubDate: 2026-12-20
tags: [ai-agents, temporal, developer-tooling, python]
draft: false
cover: ../../assets/covers/workflow-platform-tooling.png
coverAlt: "An engineer and a coding agent both use one CLI with the same commands. The CLI starts a local stack with the same queues, stores and secrets as a deployed environment, runs operations as workflows with one credential, dry runs and actions that are safe to repeat, and collects the evidence of a task into files. Beneath, three features that make the tooling usable by an agent: JSON output and a trigger that waits for the result, a debugger attached to workflow code inside the worker, and a model stub that answers to the schema of each request."
---

My [previous post](/writing/orchestrating-ai-agents-across-customers) described a workflow platform that runs AI agents for many customers, and it said little about what it takes to build a workflow on it. Without tooling, running one workflow on a laptop means signing in to the cloud account and the image registry, building base images, cloning a set of test sites and starting the stack by hand, after which the workflow is started through a module path that is hard to remember. Each workflow runs as a subprocess inside a worker container, and without a way to attach a debugger to it, a failing step is diagnosed with print statements spread across several containers.

Since coding agents now write a growing share of workflow code, the problem becomes even more pressing. An agent can implement a new step within minutes, yet it can only confirm that the step works if it is able to run the workflow and read the outcome by itself. If running the workflow requires signing in through a console or using an engineer's credentials, the agent has to stop and wait for that engineer. For this reason, the tooling has to serve two kinds of user, namely the engineers who build and operate workflows and the coding agents working alongside them.

## Local runs that behave like production

### One command, with the stack shipped inside the tool

A developer CLI is added to each workflow repository as a development dependency. A single command checks the prerequisites, signs in where it can, pulls or builds the images and starts the whole stack, from the workflow engine to every worker. On the first run it writes an environment file from a template and stops with instructions, rather than starting a stack with missing credentials that would only fail later inside a worker.

The definition of the stack, the debugger configuration and the environment template are shipped inside the CLI's package, so that no workflow repository needs a copy of its own. Copies kept in every repository tend to drift apart over time. Fetching the stack definition at runtime would also remove the copies, but the CLI and the stack it starts could then differ in version, and nothing would work offline. The cost of bundling is that any change to the stack, however small, needs a release of the CLI and a version bump in every repository that wants it.

By default, the workers run from images that were already built and published, while building them from a checkout of the platform is opt-in. Most engineers change workflows rather than the platform itself, and they should not have to build the platform to test their own steps.

### Parity with the deployed environments

In every deployed environment, the workers that run a customer workflow poll queues dedicated to it, so that no workflow runs on another customer's workers. Shared local workers would be simpler to run, yet a workflow could then be routed one way on a laptop and another way once deployed. For this reason, the local workers poll the same dedicated queues, and the CLI works out which queues to poll from the repository it is started in. When it cannot tell, or finds more than one candidate, it refuses to start, since the alternative is a stack whose workers listen on a queue that nothing schedules work on, and every triggered workflow would wait without ever running. As a result, one local stack serves one workflow repository at a time.

The same reasoning applies to storage. The deployed environments keep task state and workflow configuration in separate stores, and the local stack runs them separately as well, at the cost of one more container, so that code writing to the wrong store fails on a laptop rather than after a deployment. Credentials follow the same pattern. Deployed workers receive their workflow's secrets as environment variables, and the CLI reads the development secrets from the password manager and injects them into the local workers in the same way. The production secrets are excluded from this.

### A debugger on workflow code

For every execution, workflow code is installed into a temporary environment inside the worker, and the path of that environment normally contains an identifier that changes on every run. An editor, however, maps breakpoints from local source to the code in the container through a fixed path, so such a debugger configuration would stop working after a single run. Debug runs are therefore given a deterministic identifier, and the path stays the same from one run to the next.

When a debug run is triggered, the CLI writes the attach configurations into the editor's settings, keeping any entries the engineer had added, and waits for the debugger to attach before it starts the workflow. This works with the published images as well, since requiring a local build of the platform would make debugging one's own steps depend on a build that most engineers never need.

## Output that a program can act on

### Structured output from the first version

Every command accepts a flag that replaces the human-readable output with a single JSON document, so that an agent can parse the result rather than read it. However, keeping that JSON valid takes some care. The prerequisite checks start other programs, such as the cloud sign-in and the image builds, and if their output reaches standard output along with everything else, it corrupts the JSON and, worse, hides an interactive sign-in prompt from any program that is capturing the output. Their output is therefore sent to standard error.

Returning as soon as the work has been dispatched is enough for an engineer watching the workflow engine's interface, but not for an agent trying to find out whether its change has worked. The trigger command can therefore wait for the tasks it dispatched and report their identifiers and final statuses as one document. The waiting is done by the CLI polling the workflow engine, rather than by holding the scheduler's container open for as long as the tasks take, since once the identifiers are known, no knowledge of the platform's internals is needed to wait for a result. As a result, an agent can check whether its change worked without opening the workflow engine's interface.

### Tests that do not depend on a model

The file watcher, which rebuilds workflow packages and stores their configuration as files change, skips the separate working copies that coding agents create for their branches, since otherwise it could overwrite the configuration from the main branch with a feature branch's version. Credentials can also be loaded from an explicit file instead of the password manager, so that a test harness has a credential source it can reproduce.

Integration tests in a workflow repository start the same stack through a test plugin, which replaces the model gateways with a stub. Pointing tests at the real gateways would cost money, add latency and make the tests flaky, whereas canned responses would need a fixture for every workflow and every step. The stub reads the schema of the expected answer from the request itself and returns a minimal answer that satisfies it, so one stub serves every workflow. It also records each request, which lets a test check how a decision was routed and that the credential sent was a placeholder rather than a real one. The cost is that the stub always reports a high confidence, so the workflow takes the automated route, and the route through human review has to be tested in other ways.

## Operations run as workflows

### A CLI that needs one credential

Recovering a failed task, for instance, means finding the failed runs, cleaning the task's state from every system that holds it and starting it again. If that logic ran on the operator's laptop, the laptop would need credentials for each of those systems as well as for the workflow engine. It runs instead as workflows on a dedicated tooling worker in each environment, and the CLI only starts a workflow and renders its result, so the only credential it needs is the one for the workflow engine. Read-only commands that need nothing but the workflow engine stay in the CLI, where a round trip to a worker would add nothing.

This is what the previous post meant by operators acting on the platform through workflows. Each action is durable and recorded like any other work, nobody needs direct access to the systems underneath, and the same commands can be run from a manual CI pipeline. The cost is another worker to build, deploy and keep healthy in every environment, along with a new failure mode, since a tooling workflow can itself get stuck. A separate command terminates a stuck tooling workflow and refuses anything else, because a workflow's task has to be cancelled instead, which lets its clean-up run on the way out.

The developer and operator commands could be published as two separate packages, so that a developer tool could never be pointed at production by accident. However, the operator commands add only a few dependencies and most engineers would install both, so they live in one CLI, under a sub-command. The separation between development and production relies on credentials instead, since the operator commands hold a single credential and every action that changes state runs on a worker rather than on a laptop.

### Actions that are safe to repeat

Every command that changes state can run as a dry run first. Recovery groups failed runs by task and skips any task that already has a newer successful run, so running it twice does not restart work that has since succeeded. Its clean-up keeps the output of the step that first collected the task, because the restarted run reads it and nothing would write it again. However, clean-up failures are not all treated the same way. A failure to clean the task's state or its stored data blocks the restart, since the new run would inherit stale state, whereas a failure in a secondary system, such as reporting, is recorded without blocking it, because the worst outcome is a stale entry that is visible for a while.

## Evidence collected into files

When a single task goes wrong, the evidence is spread across the workflow engine's history, the logs, the distributed trace, the stored task data and the version of the workflow graph that the task ran on. A trace command starts from one identifier and collects all of it into a directory: a summary in Markdown, the full result in JSON, the logs, a summary of the history, the route the task took through the graph, its trace as a tree of spans and a diagram of the graph with that route drawn on it.

A dashboard could show the same evidence to an engineer, yet an agent would have to drive a browser to read it, whereas a directory of files can be read by both. An engineer can read it or compare it with the bundle of another execution, while an agent can search it with the tools it already uses for code, without the whole history passing through its context. The history is summarised rather than copied, because the raw history of a long task is far larger than the workflow engine allows a single result to be, and most of it is the engine's own bookkeeping. The diagram is drawn on the version of the graph that the task actually ran, and when that version is no longer available it falls back to the current one and says so at the top. Without that warning, an old run drawn on today's graph could show a route that no longer exists. A source that fails is recorded as a stub rather than stopping the rest, so that a missing section is never mistaken for missing data. The cost is that a bundle is a snapshot, which has to be collected again once the task moves on.

## Where the tooling stops

Parity with production is partial. A local stack serves one workflow repository at a time, the steps that run an agent still call a real model and a real sandbox, and behaviour that depends on the load or the network of a deployed environment can only be observed there. The CLI has also grown into a large surface, and each new command has to be documented and kept consistent with the others. That matters as much for agents as for engineers, since an agent relies on a command's help text and output far more than on what a colleague could tell it.

<div class="callout">

## Tooling for the agent as well as the engineer

The previous post was about keeping the model inside decision steps. Yet how quickly a new workflow can be built depends just as much on the tooling around the platform, and in particular on whether a coding agent can run and debug a workflow without waiting for an engineer. What remains open is how much of the repair, beyond collecting the evidence, an agent should be allowed to start on its own.

</div>

## References

- [Orchestrating AI agents for many customers on one platform](/writing/orchestrating-ai-agents-across-customers), my previous post
- [Temporal workflows](https://docs.temporal.io/workflows), Temporal
- [debugpy](https://github.com/microsoft/debugpy), Microsoft
