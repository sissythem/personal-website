---
title: Building an AI reviewer that is allowed to merge
description: An AI reviewer that can approve and merge pull requests is an attack surface. This is how I built tiered-review for GitHub so that the model proposes findings and plain code holds all the power.
pubDate: 2026-12-06
tags: [code-review, ai-agents, security, python]
draft: false
---

In my [previous post](/writing/ai-code-review-bottleneck) I described a tiered review in which an AI reviews every merge request, while people read only the ones that really need them. That was a design for GitLab and for my team. Since then, I have built an open source version for GitHub, called [tiered-review](https://github.com/sissythem/tiered-review), which anyone can add to a repository with a reusable workflow.

Building it changed what I thought the hard part was. Getting a model to review a diff is the easy step, since a coding agent with a good set of rules already does it well. The hard part is deciding what the model is allowed to do with its review, because a bot that can approve and merge is also something an attacker would like to control. Most of the design is therefore about limiting the model rather than about the review itself.

## The model holds no power

The first decision was that the model never makes a decision. It reads the code and returns findings, while everything that follows is done by code that can be read and tested. This is not a stylistic choice: a model that holds a token with write access can be talked into using it, whereas a model without one cannot.

A run is split into three GitHub Actions jobs, each of which holds only the credentials it needs:

- **Triage** reads the pull request with a read-only token and holds the key of the classifier. It checks out only the tool, never the author's code.
- **Review** is the only job that checks out the author's code and the only one that runs a model over it. It holds the Anthropic key and a token that can read contents, so there is nothing for the model to write with.
- **Post** mints a GitHub App token in the step before it is used, scoped to the repository, and publishes the outcome. It never touches the code.

The jobs pass typed JSON records to each other, and each record validates its own invariants. For example, a triage record is either skipped or triaged, but never both. Since the review job cannot write and the post job never sees the code, a successful attack on the model alone does not give anyone the ability to merge.

The post job also does not trust the findings blindly. They must point at lines that exist in the diff, duplicates are merged, and anything shaped like a credential is redacted before it is posted. If the review failed, secrets were found, an injection is suspected or a person has an open thread, there is no approval at all. Otherwise the bot approves, and on the simple tier it enables auto-merge pinned to the commit it reviewed, so that a push made in the meantime cannot slip through.

## Assuming the pull request is hostile

A pull request is text written by someone else, and often by an agent working from text written by someone else. The design therefore assumes it is hostile, which shows in a few places.

The configuration is read from the base branch and not from the pull request, so a change cannot loosen the rules it is reviewed against. In the same way, repositories can add risky paths to the defaults but never remove them, and a change touching CI configuration, Dockerfiles, infrastructure, authentication, migrations or dependency manifests can never be simple, whatever the classifier says. Pull requests from forks are not run at all, since they must never reach a job holding secrets.

Prompt injection is checked twice. A deterministic scan looks for instruction overrides, role hijacks, directives aimed at the reviewer and hidden Unicode in the title, the description and the added lines, after normalising the text so that styled or full-width letters still match. Separately, the classifier answers its own question about whether the text addresses an AI reviewer. Either check is enough to withhold the approval. Since a false alarm costs only a human review, the rules lean towards catching.

The agent itself is boxed in. It gets read-only tools limited to the checkout, explicit denials for the home directory and environment dumps, a throwaway `HOME` and a minimal environment, while the new commits are scanned with gitleaks before any model sees them. Lastly, only the bot's own comment is ever edited. The state of a previous review lives in a hidden marker in that comment, so the marker is honoured only if the bot wrote it, which means pasting a forged one into another comment achieves nothing.

None of this is complete, which is why the repository has a section on what is not defended. A determined injection that paraphrases, spreads over several lines or hides in a file whose patch GitHub omits will get past the scan, and an agent holding an API key may find a way to expose it. For these reasons, a complex pull request is never merged automatically, and the reviewer is given a dedicated, spend-limited key that is cheap to rotate. Writing the limits down also made it easier to decide where the next check was worth adding.

## Keeping the code testable

The package follows a ports-and-adapters layout. The core, which holds the models and the pure decisions such as the policy, the gates and the tier, performs no I/O. Each external dependency, such as GitHub, the classifier or the agent, is a single-method `Protocol`, and the adapters implement these and translate library errors into the project's own.

As in my [monorepo](/writing/monorepo-with-coding-agents), the boundaries are enforced by tools rather than by a README: import-linter contracts forbid the core from importing any adapter, the CLI or an HTTP library, and pyright runs in strict mode. Since agents are good at finding an import that happens to work, a contract that fails in CI was the only reliable way to keep the layers apart.

The tests use fakes instead of mocks. Pyright checks that every fake conforms to its protocol, the HTTP adapters run against `httpx.MockTransport`, and decisions are tested with tables of cases. As a result, a complete run can be exercised without touching the network, and the decisions that matter most, such as when a pull request counts as simple, are the easiest ones to read.

## Earning trust gradually

A tool that can merge should not start by merging. A mode in `.github/tiered-review.yml` controls how far the bot may act, and each mode includes the previous one:

- `shadow` writes the triage and the outcome it would have chosen to the job summary only
- `comment` also posts the walkthrough and the findings on the pull request
- `approve` may also approve
- `automerge` may also enable auto-merge on simple pull requests

The mode is read from the base branch as well, so it can be raised only by a change that someone has reviewed and merged.

Behind the ladder sits a benchmark. Its main measure is the share of pull requests triaged as simple that a person had labelled complex, which I call the false-simple rate, because each one of those would get the light review and could merge unread. The opposite mistake, a simple change sent down the complex path, only costs money and time. The labels are written before the benchmark is run and are never changed after seeing what triage said, which keeps the measure honest.

Reviews are also incremental, as they would be for a person. A rebase with an unchanged diff, recognised by its `git patch-id`, carries the earlier outcome over without calling the model, and new commits on a reviewed head are reviewed on their own, while a rewritten history gets a full review.

## Built one small pull request at a time

The repository was built with coding agents, one small pull request at a time, following a roadmap kept in the repository. Each step was a few hundred lines at most, starting with the tooling and the core vocabulary, then triage, then the review, and only after that approvals and auto-merge. The order was deliberate: the parts that decide what is allowed to happen were written, and tested, before the part that makes things happen.

This is the same bottleneck I started from, seen from the other side. Small pull requests are easy to review, and having the tiers and the checks in place early meant that the tool was held to the same rules it would later enforce on others.

## Next steps

The roadmap lists a demo repository with example pull requests on both tiers, so that the behaviour can be seen without installing anything. After that, I'd like to look at limiting the number of review rounds, as Anthropic does, and at a smarter way of choosing the models for each tier based on what each run costs.

<div class="callout">

## What I took away

I started this thinking of it as a review problem and finished it thinking of it as a permissions problem. A good reviewer makes the bot useful, yet only the boundaries around it make it safe to let it approve anything. For this reason, the part I would copy into any other tool that acts on a model's output is the split between the one that proposes and the one that decides, with the second being plain code, with no token for the first to misuse.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review), the repository, with its [security](https://github.com/sissythem/tiered-review/blob/main/docs/security.md) and [architecture](https://github.com/sissythem/tiered-review/blob/main/docs/architecture.md) documents
- [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/), Anthropic
- [Introducing System One models and Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev), TypeSafe
- [Trojan Source](https://trojansource.codes), Boucher and Anderson
