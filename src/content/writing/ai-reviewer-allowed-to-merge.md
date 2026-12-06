---
title: Building an AI reviewer that is allowed to merge
description: tiered-review is the open source GitHub version of my tiered AI code review. This is how it is built so that the model only proposes findings, while plain code decides what happens to them.
pubDate: 2026-12-06
tags: [code-review, ai-agents, security, python]
draft: false
cover: ../../assets/covers/ai-reviewer-allowed-to-merge.png
coverAlt: "Two jobs side by side: the review job runs Claude Code, which reads the whole checkout but holds no write token and cannot approve or merge, and passes findings to the post job, where plain code checks every finding against the diff, withholds approval on any doubt and holds the only write token."
---

In my [previous post](/writing/ai-code-review-bottleneck) I described a tiered review, in which an AI reviews every merge request and people read only the ones that need them. Since then, I have built an open source version for GitHub, called [tiered-review](https://github.com/sissythem/tiered-review), and most of the work turned out to have little to do with the review itself. A coding agent already reads a diff and comments on it well enough. Letting its answer approve and merge a change is different, since the diff was written by somebody else, and often by an agent working from text written by somebody else.

Simon Willison calls the combination the [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): an agent that reads untrusted content, has access to private data and can communicate externally can be made to leak that data. A naive reviewer fits it closely. The pull request is the untrusted content, the agent holds an API key, and approving or merging reaches outside the agent. I therefore started from the assumption that the model will sooner or later be talked into something, and designed the tool so that this matters as little as possible.

## The responsibilities of an AI reviewer

Two core requirements shaped most of the design. First, a risky or complex pull request must never be merged automatically: the AI may review it and even approve it, yet the decision to involve another engineer remains with the author. Second, a review that fails, for whatever reason, has to leave the pull request exactly as it was, waiting for an engineer to review it. Catching every bug is deliberately not among the requirements, since the quality of the review can keep improving, whereas these two concern what happens around it.

## The model proposes and code decides

As a result, the model is never in charge of the final decisions. It reads the code and returns its findings as data. However, validating those findings, deciding the outcome, approving or enabling auto-merge and writing to GitHub are all implemented in ordinary code, which is far easier to read, understand and test than a model's judgement.

To keep the two apart, a run is split into three GitHub Actions jobs, each holding only what it needs:

| Job | Holds | Checks out |
|---|---|---|
| Triage | A read-only token and the key of the classifier | Only the tool |
| Review | A read-only token (not passed to the agent) and the Anthropic key | The pull request |
| Post | A GitHub App token, minted in the job and scoped to the repository | Only the tool |

Only the review job sees the author's code, and only there is a model run over it. However, the review job cannot write anything. The post job, in turn, can write but never sees the code, only a typed JSON record produced by the review. Every job starts from empty permissions, and no checkout leaves a token in `.git/config` for the agent to read.

A single job that checks out the code, runs the model and posts the result would have been simpler and cheaper. It would also hand a write token to a model that has just read hostile text, which is why the work is split. The cost is paid in plumbing: the records move between jobs as artefacts, and a container image carries the tool, Claude Code and gitleaks so that no job installs anything at run time.

Findings are not taken at face value either. Each one has to point at lines that exist in the diff, duplicates are merged, and anything shaped like a credential is redacted, with a suggestion containing one withheld altogether. The list is capped, although never in a way that drops a blocking finding.

## Why the model does not decide the tier

The tier decides how much the tool is allowed to do, since only simple pull requests can be merged automatically, so I did not want a model to decide it. Asking a language model for a verdict is the obvious option, yet its answer is a sentence, which cannot be checked against a threshold, and its confidence is not calibrated. Triage therefore combines rules with a classifier.

The rules are plain code. A path policy marks anything touching CI configuration, Dockerfiles, infrastructure, authentication, secrets, migrations or dependency manifests as complex, a limit of 200 changed lines applies, and unresolved threads from people or failed checks rule out the simple tier. The classifier is a System One model: instead of generating text, it answers a few typed questions with a probability for every option, so the threshold can be set and checked rather than guessed.

A pull request is simple only if every rule passes and the classifier is confident, which by default means at least 0.8 on light effort, low risk and the safe lane. When the classifier is unsure, or unavailable, the pull request is complex. Repositories can add path rules but never remove the defaults, and there is a label for forcing the complex tier but deliberately none for forcing the simple one.

The cost is a conservative tool. Some small, harmless changes take the careful path and use a person's time, and I prefer that to the opposite mistake, which merges code nobody read.

## Treating the pull request as hostile

A few smaller decisions follow from assuming that the author may be an adversary.

### Configuration comes from the base branch

If a pull request could edit `.github/tiered-review.yml`, it could raise its own mode or loosen its own rules. The configuration is therefore read from the base branch, so a change to it takes effect only once it has been reviewed and merged.

### Injection is checked twice

A deterministic scan reads the title, the description and the added lines for instruction overrides, directives aimed at the reviewer, chat-template markers and hidden Unicode, after normalising the text. In addition, the classifier answers its own question about whether the text addresses an AI reviewer, and either check is enough to withhold the approval. Since a hit costs only a human review, the rules lean towards catching, and the false positives are known: a test that quotes a full injection phrase is a hit by design, as are zero-width joiners in emoji and pull requests that edit prompts for an AI product.

### The agent is restricted, but that is not the boundary

The agent gets read-only tools limited to the checkout, a throwaway `HOME` and a minimal environment, and gitleaks scans the new commits before any model sees them. These are layers of defence, yet what the job holds is what really counts, which is why the review job has no write token and why its API key is a dedicated, spend-limited one that is cheap to rotate.

### Only the bot's own comment is edited

The state of an earlier review is kept in a hidden marker in the walkthrough comment. The post job honours the marker only when the bot itself wrote the comment, so a forged marker pasted into another comment cannot carry an approval over.

## Failing closed

Each failure path was chosen to end with a person rather than with an approval:

- A review that fails, times out or returns something that does not validate gives a neutral check and no approval.
- Secrets found in the new commits skip the AI review altogether.
- A suspected injection, or an open thread from a person, withholds the approval.
- A newer push cancels the run before it, and the post job re-reads the head and writes nothing if it has moved. Approvals are pinned to the head that was reviewed, and earlier bot approvals are dismissed before a new one is posted.
- Pull requests from forks are not run, so they never reach a job holding secrets.

Reviews are also incremental, since reviewing everything again on every push would cost money and make the bot noisy. A rebase with an unchanged diff, recognised by its `git patch-id`, carries the earlier outcome over without calling the model, new commits on a reviewed head are reviewed on their own, and a rewritten history gets a full review. Carrying an outcome over risks reusing a stale one, which is what the marker check and the pinned head guard against.

## Keeping the decisions testable

The decisions that matter most, such as when a pull request counts as simple or when an approval is withheld, live in a core that performs no I/O. For instance, the tier is a pure function over frozen models, and its tests are a table of cases. Each external dependency (GitHub, the classifier, the agent) sits behind a single-method `Protocol`, with an adapter implementing it and translating library errors into the project's own.

As in my [monorepo](/writing/monorepo-with-coding-agents), these boundaries are enforced by import-linter contracts instead of a README, since agents are good at finding an import that happens to work, and pyright runs in strict mode. A complete run can therefore be tested against in-memory fakes, each of which is checked against the protocol it implements.

<div class="callout">

## So, can a model be trusted to approve?

I started out expecting the hard part to be the quality of the review, yet most of the work went into what the reviewer is allowed to do. A better model finds more bugs, however it can still be talked into a mistake, and the cost of that mistake depends on what it holds at the time. For that reason, the rule I would take to any tool acting on a model's output is to give the model nothing I would not give to the author of the pull request.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review), with its [architecture](https://github.com/sissythem/tiered-review/blob/main/docs/architecture.md) document
- [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/), Simon Willison
- [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/), Anthropic
- [Introducing System One models and Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev), TypeSafe
