---
title: Building an AI reviewer that is allowed to merge
description: A reviewer that can approve and merge pull requests is an attack surface. This is how I designed tiered-review for GitHub so that the model proposes findings and plain code holds all the power.
pubDate: 2026-12-06
tags: [code-review, ai-agents, security, python]
draft: false
cover: ../../assets/covers/ai-reviewer-allowed-to-merge.png
coverAlt: "Two jobs side by side: the review job runs Claude Code, which reads the whole checkout but holds no write token and cannot approve or merge, and passes findings to the post job, where plain code checks every finding against the diff, withholds approval on any doubt and holds the only write token."
---

In my [previous post](/writing/ai-code-review-bottleneck) I described a tiered review, in which an AI reviews every merge request and people read only the ones that need them. I have since built an open source version for GitHub, called [tiered-review](https://github.com/sissythem/tiered-review). Most of its design has little to do with reviewing. A model that reads a diff and comments on it is a solved problem, whereas a model whose review can approve and merge a change is a different one, because whoever controls the text it reads controls the merge button.

Simon Willison describes the [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): an agent that has access to private data, reads untrusted content and can communicate externally can be made to leak that data. A reviewer fits this closely. The pull request is untrusted content, often written by an agent working from other untrusted content, the agent holds an API key, and approving or merging is an external action. The design therefore starts from the assumption that the model will, at some point, be talked into something, and tries to make sure that this does not matter.

## What the system has to guarantee

The requirements are few, and they come in two groups. A pull request that is risky must never merge without a person reading it, and the model must not be able to change that, whatever the pull request says. In addition, a review that fails in any way must leave the pull request exactly where it was, waiting for a person.

The tool is not required to catch every bug, and it is not required to resist a determined attacker. The first can be improved over time, while the second is not achievable with a model in the loop, as I explain in the last section. What can be guaranteed is the blast radius: what a successful attack gains.

## The model proposes and code decides

The central decision is that the model never makes one. It reads the code and returns findings, while everything that follows is done by code that can be read and tested: validating the findings, deciding the outcome, and writing to GitHub.

A run is split into three jobs, so that no single job holds everything an attacker would need:

| Job | Holds | Checks out |
|---|---|---|
| Triage | A read-only token and the key of the classifier | Only the tool |
| Review | A token that can read contents, and the Anthropic key | The pull request |
| Post | A GitHub App token, minted in the job and scoped to the repository | Only the tool |

The review job is the only one that sees the author's code, and the only one that runs a model over it. However, it holds nothing that can write. The post job can write, yet it never sees the code, only a typed JSON record from the review. Each job starts from empty permissions and is granted only its own, and no checkout leaves a token in `.git/config` for the agent to read.

The alternative was a single job that checks out the code, runs the model and posts the result, which is simpler and cheaper. It also means that one successful injection yields a model with a write token, so I rejected it. The cost of the split is paid in plumbing: records passed between jobs as artefacts, and a container image carrying the tool, Claude Code and gitleaks so that no job installs anything at run time.

Findings are not trusted either. They must point at lines that exist in the diff, duplicates are merged, and anything shaped like a credential is redacted, while a suggestion containing one is withheld entirely. The list is capped, although never in a way that drops a blocking finding.

## Why the tier is not decided by the model

The tier decides how much the tool is allowed to do, since only simple pull requests can be merged automatically. For this reason, I did not want the model to decide it.

I considered asking a language model for a verdict. It is the obvious option, yet its answer is a sentence that cannot be tested against a threshold, and its confidence is not calibrated. Instead, triage combines rules and a classifier. The rules are plain code: a path policy that makes anything touching CI configuration, Dockerfiles, infrastructure, authentication, secrets, migrations or dependency manifests complex, a size limit of 200 changed lines, and gates for unresolved human threads and failed checks. The classifier is a System One model, which answers a few typed questions with a calibrated probability for every option, so that the thresholds can be set and checked rather than guessed.

A pull request is simple only if every rule passes and the classifier is confident, which defaults to 0.8 on light effort, low risk and the safe lane. A classifier outage makes a pull request complex and never simple, and the same holds when the classifier is unsure. Repositories can add path rules but never remove the defaults, and there is deliberately no label for forcing the simple tier, whereas there is one for the complex tier.

The price is a conservative tool. Some small, harmless changes take the careful path and cost a person's time, which I accept, since the opposite mistake is the one that merges unread code.

## Treating the pull request as hostile

Several smaller decisions follow from assuming the author is an adversary.

**Configuration is read from the base branch.** A pull request that could edit `.github/tiered-review.yml` could raise its own mode or loosen its own rules. The consequence is that a configuration change takes effect only once it has been reviewed and merged.

**Injection is checked twice.** A deterministic scan looks for instruction overrides, role hijacks, directives aimed at the reviewer, chat-template markers and hidden Unicode in the title, description and added lines, after normalising the text so that full-width and styled letters still match. Separately, the classifier answers its own question about whether the text addresses an AI reviewer. Either check withholds the approval. Since a hit costs only a human review, the rules lean towards catching, and the false positives are known: a test that quotes a full injection phrase is a hit by design, as are zero-width joiners in emoji sequences and pull requests that edit prompts for an AI product.

**The agent is boxed in, but the box is not the boundary.** It gets read-only tools limited to the checkout, a throwaway `HOME` and a minimal environment, and the new commits are scanned with gitleaks before any model sees them. However, a deny rule in Claude Code matches command text, not programs, so a command run another way can slip through. The real boundary is therefore what the job holds, which is why the review job has no write token and why its API key is a dedicated, spend-limited one that is cheap to rotate.

**Only the bot's own comment is edited.** The state of an earlier review is kept in a hidden marker inside the walkthrough comment. The post job honours that marker only if the bot itself wrote the comment, so that pasting a forged marker into another comment cannot carry an approval over.

## Failing closed

Every failure path was chosen to end with a person, never with an approval:

- A review that fails, times out or returns something that does not validate produces a neutral check and no approval.
- Secrets found in the new commits skip the AI review altogether.
- A suspected injection, or an open thread from a person, withholds the approval.
- A newer push cancels the run before it, and the post job re-reads the head and writes nothing if it has moved. Approvals are pinned to the head that was reviewed, and earlier bot approvals are dismissed before a new one is posted.
- Pull requests from forks are not run, so they never reach a job holding secrets.

Reviews are also incremental, since re-reviewing everything on every push would cost money and would make the bot noisy. A rebase with an unchanged diff, recognised by its `git patch-id`, carries the earlier outcome over without calling the model, while new commits on a reviewed head are reviewed on their own, and a rewritten history gets a full review. The risk in carrying an outcome over is a stale one, which is what the marker check and the pinned head are for.

## Keeping the decisions testable

The decisions that matter most, such as when a pull request counts as simple or when an approval is withheld, live in a core that performs no I/O. Each external dependency, whether GitHub, the classifier or the agent, is a single-method `Protocol` implemented by an adapter, which also translates library errors into the project's own. import-linter contracts forbid the core from importing any adapter, the CLI or an HTTP library, and pyright runs in strict mode.

As a result, a complete run is tested against in-memory fakes, and each fake is checked by pyright against the protocol it implements. This matters beyond style. The code that decides what is allowed to happen is the code an attacker would target, so it should be the easiest part to read and the cheapest to test exhaustively, with decisions covered by tables of cases.

## What is not defended

The repository keeps a list of known gaps, and the most important ones are these:

- **A determined injection.** Regular expressions catch common phrasings and cheap obfuscation. A paraphrase, another language, instructions spread over several lines, or text in a file whose patch GitHub omits will get past them, and so will confusable letters such as a Cyrillic "а", which NFKC normalisation does not fold. The classifier is the second net, and it can miss too.
- **A determined exfiltration.** The Anthropic key is still in the agent's process. An injection that gets through might find a way to the key and encode it, with base64, reversed or split across findings, so that the redaction does not recognise it.
- **Suppressed findings.** An injection can make the reviewer miss real problems. This is the reason a complex pull request is never merged automatically, so that a person still merges it.
- **A malicious maintainer.** Someone who can edit the base branch can change the configuration, the policy and the tool itself.

None of these can be closed completely while a model reads untrusted text. What the design does is limit the consequence: a successful injection costs a missed finding or a leaked, rotatable key, and it does not cost a merge of risky code.

<div class="callout">

## So, can a model be trusted to approve?

I no longer think of this as a question about the model. A better reviewer finds more bugs, yet it does not make the approval safer, since a model that is correct 99 times and talked into a mistake once is still talked into it. What makes the approval safe is the part around the model: what it holds, what it can be told, and what happens when it fails. For this reason, the rule I would apply to any tool that acts on a model's output is to give the model nothing that I would not give to the author of the pull request.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review), with its [security](https://github.com/sissythem/tiered-review/blob/main/docs/security.md) and [architecture](https://github.com/sissythem/tiered-review/blob/main/docs/architecture.md) documents
- [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/), Simon Willison
- [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/), Anthropic
- [Introducing System One models and Jev](https://typesafe.ai/blog/introducing-system-one-models-and-jev), TypeSafe
- [Trojan Source](https://trojansource.codes), Boucher and Anderson
