---
title: Building an AI reviewer that is allowed to merge
description: tiered-review is the open source GitHub version of my tiered AI code review. This is how it is built so that the model only proposes findings, while plain code decides what happens to them.
seoDescription: "How tiered-review, my open source AI code review for GitHub, is built: the model only proposes findings, and plain code decides what happens to them."
pubDate: 2026-12-06
tags: [code-review, ai-agents, security, python]
draft: false
cover: ../../assets/covers/ai-reviewer-allowed-to-merge.png
coverAlt: "Two jobs side by side: the review job runs Claude Code, which reads the whole checkout but holds no write token and cannot approve or merge, and passes findings to the post job, where plain code checks every finding against the diff, withholds approval on any doubt and holds the only write token."
---

In my [previous post](/writing/ai-code-review-bottleneck) I described a tiered review, in which an AI reviews every merge request and engineers read only those that need their attention. Since then, I have implemented an open source version for GitHub, called [tiered-review](https://github.com/sissythem/tiered-review), and most of the effort turned out to concern the boundaries around the review rather than the review itself. A coding agent can already read a diff and comment on it adequately. Allowing its answer to approve and merge a change is a different matter, since the diff is written by somebody else, often by an agent working from text written by somebody else.

Simon Willison describes the combination as the [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): an agent that reads untrusted content, has access to private data and can communicate externally can be made to leak that data. A naive reviewer matches this description closely. The pull request is the untrusted content, the agent holds an API key, and approving or merging is an action that reaches outside the agent. The design therefore starts from the assumption that the model will, sooner or later, be persuaded to do something it should not, and aims to limit what such a failure can cost.

## The responsibilities of an AI reviewer

Two core requirements shaped most of the design. First, a risky or complex pull request must never be merged automatically: the AI may review it and even approve it, yet the decision to involve another engineer remains with the author. Second, a review that fails, for whatever reason, has to leave the pull request exactly as it was, waiting for an engineer to review it. Catching every bug is deliberately not among the requirements, since the quality of the review can keep improving, whereas these two concern what happens around it.

## The model proposes and code decides

As a result, the model is never in charge of the final decisions. It reads the code and returns its findings as data. However, validating those findings, deciding the outcome, approving or enabling auto-merge and writing to GitHub are all implemented in ordinary code, which is far easier to read, understand and test than a model's judgement.

To keep the two apart, a run is split into three GitHub Actions jobs, each of which holds only what it needs:

| Job | Holds | Checks out |
|---|---|---|
| Triage | A read-only token and the key of the classifier | Only the tool |
| Review | A read-only token (not passed to the agent) and the Anthropic key | The pull request |
| Post | A GitHub App token, minted in the job and scoped to the repository | Only the tool |

Only the review job sees the author's code, and it is the only job in which a model runs over it. However, the review job cannot write anything. The post job, in turn, is able to write but never sees the code, only a typed JSON record produced by the review. Every job starts with empty permissions and is granted only its own, while no checkout leaves a token in `.git/config` for the agent to read.

A single job that checks out the code, runs the model and posts the result would have been simpler and cheaper. However, it would give a write token to a model that has just read hostile text, which is the reason for the split. The cost lies in the additional wiring: the records are passed between jobs as artefacts, and a container image bundles the tool, Claude Code and gitleaks so that no job has to install anything at run time.

Findings are not accepted at face value either. Each one has to point at lines that exist in the diff, duplicates are merged, and anything shaped like a credential is redacted, while a suggestion containing one is withheld altogether. The list is capped, although never in a way that drops a blocking finding.

## Why the model does not decide the tier

The tier determines how much the tool is allowed to do, since only simple pull requests can be merged automatically. For this reason, I did not want a model to decide it. Asking a language model for a verdict is the obvious option, yet the answer is free text, which cannot be checked against a threshold, and its confidence is not calibrated. Triage therefore combines rules with a classifier.

The rules are implemented in plain code. A path policy classifies as complex any change touching CI configuration, Dockerfiles, infrastructure, authentication, secrets, migrations or dependency manifests, a limit of 200 changed lines applies, and unresolved threads from engineers or failed checks rule out the simple tier. The classifier is a System One model: instead of generating text, it answers a few typed questions with a probability for each option, so that the thresholds can be tuned and verified rather than guessed.

A pull request is simple only if every rule passes and the classifier is confident, which by default means a probability of at least 0.8 for light effort, low risk and the safe lane. When the classifier is unsure or unavailable, the pull request is treated as complex. Repositories can add path rules but never remove the defaults, and there is a label to force the complex tier but, deliberately, none to force the simple one.

The cost is a conservative tool. Some small and harmless changes follow the careful path and take an engineer's time, which I prefer to the opposite mistake of merging code that nobody has read.

## Treating the pull request as hostile

Several smaller decisions follow from the assumption that the author of a pull request may be an adversary.

### Injection is checked twice

A deterministic scan reads the title, the description and the added lines, looking for instruction overrides, directives aimed at the reviewer, chat-template markers and hidden Unicode, after the text has been normalised. In addition, the classifier answers its own question about whether the text addresses an AI reviewer, and either check is enough to withhold the approval. Since a hit costs only a review by an engineer, the rules are tuned towards catching, and the false positives are known: a test that quotes a complete injection phrase is a hit by design, as are zero-width joiners in emoji and pull requests that edit prompts for an AI product.

### The agent is restricted, but that is not the boundary

The agent is given read-only tools limited to the checkout, a throwaway `HOME` and a minimal environment, while gitleaks scans the new commits before any model sees them. These restrictions are layers of defence, yet what the job holds is what matters most, which is why the review job has no write token and why its API key is a dedicated, spend-limited one that is cheap to rotate.

### Only the bot's own comment is edited

The state of an earlier review is stored in a hidden marker inside the walkthrough comment. The post job honours the marker only when the bot itself wrote the comment, so that a forged marker pasted into another comment cannot carry an approval over.

## Failing closed

Each failure path was chosen to end with an engineer rather than with an approval:

- A review that fails, times out or returns something that does not validate results in a neutral check and no approval.
- Secrets found in the new commits skip the AI review altogether.
- A suspected injection, or an open thread from an engineer, withholds the approval.
- A newer push cancels the run before it, and the post job re-reads the head and writes nothing if it has moved. Approvals are pinned to the head that was reviewed, and earlier bot approvals are dismissed before a new one is posted.
- Pull requests from forks are not run, so they never reach a job holding secrets.

Reviews are also incremental, since reviewing everything again on every push would increase the cost and repeat comments that were already made. A rebase with an unchanged diff, recognised by its `git patch-id`, carries the earlier outcome over without calling the model, new commits on a reviewed head are reviewed on their own, and a rewritten history receives a full review. Carrying an outcome over risks reusing a stale one, which is what the marker check and the pinned head guard against.

## Staged adoption in a repository

Each repository that uses the tool configures it in its own `.github/tiered-review.yml`, which sets the mode, the thresholds, the models and any additional path rules. The mode determines how far the tool is allowed to act, and each mode includes everything permitted by the previous ones:

- `shadow`: the triage and the outcome the tool would have chosen are written to the job summary only
- `comment`: the walkthrough and the findings are also posted on the pull request
- `approve`: the tool may also approve
- `automerge`: the tool may also enable auto-merge on simple pull requests

A repository without the file runs in `shadow` mode, so that the tool is introduced by observation before it is given any authority, and an engineer then decides when to move to the next mode. This decision is made outside the pull request under review: the configuration is read from the base branch, which means that a change to it takes effect only after it has been reviewed and merged. The practical steps are described in the [setup](https://github.com/sissythem/tiered-review/blob/main/docs/setup.md) and [configuration](https://github.com/sissythem/tiered-review/blob/main/docs/configuration.md) guides.

## Keeping the decisions testable

The decisions that matter most, such as when a pull request counts as simple or when an approval is withheld, are implemented in a core that performs no I/O. For instance, the tier is a pure function over frozen models, and its tests are a table of cases. Each external dependency (GitHub, the classifier, the agent) sits behind a single-method `Protocol`, which an adapter implements while translating library errors into the project's own.

As in my [monorepo](/writing/monorepo-with-coding-agents), these boundaries are enforced by import-linter contracts instead of a README, since agents are very good at finding an import that happens to work, and pyright runs in strict mode. A complete run can therefore be tested against in-memory fakes, each of which is checked against the protocol it implements.

<div class="callout">

## So, can a model be trusted to approve?

I started out expecting the hard part to be the quality of the review, yet most of the work went into defining what the reviewer is allowed to do. A better model finds more bugs, however it can still be talked into a mistake, and the cost of that mistake depends on what it holds at the time. For that reason, the rule I would apply to any tool acting on a model's output is to give the model nothing that I would not give to the author of the pull request.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review), with its [architecture](https://github.com/sissythem/tiered-review/blob/main/docs/architecture.md), [setup](https://github.com/sissythem/tiered-review/blob/main/docs/setup.md) and [configuration](https://github.com/sissythem/tiered-review/blob/main/docs/configuration.md) documents
- [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/), Simon Willison
- [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/), Anthropic
- [Introducing System One models and Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev), TypeSafe
