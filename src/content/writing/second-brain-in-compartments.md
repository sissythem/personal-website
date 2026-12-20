---
title: A second brain for Claude Code, kept in compartments
description: Claude Code starts every session knowing nothing about the last one. brain-kit gives each part of my work its own notes vault, its own profile and its own rules about what may move between them.
seoDescription: "Claude Code forgets every session. brain-kit gives each part of my work its own notes vault, its own profile and its own rules about what may move between them."
pubDate: 2026-12-14
tags: [ai-agents, claude-code, knowledge-management, go]
draft: false
cover: ../../assets/covers/second-brain-in-compartments.png
coverAlt: "Three compartments side by side, work, project and personal, each with its own profile, vault and index. Work and project never exchange content, work reaches personal only when rewritten for the outside, and personal reaches the others only for the item named."
---

Every Claude Code session starts from nothing. Whatever the previous session found out, such as why a design was rejected, which command runs a single test or what was agreed in a meeting, has to be explained again or rediscovered by reading the same files. Instruction files help with the stable part of that, yet they hold rules rather than the state of the work, and nobody updates them after every session.

A folder of markdown notes in git fixes most of this, and it is what a second brain for a coding agent usually amounts to. The session reads the latest state when it starts and writes down what it learned as it goes, so that the next session, or the same one after `/clear`, carries on from the notes. Since I use Claude Code for an employer's work, for side projects and for my own career and writing, the question that shaped the design was not what the notes should hold but who is allowed to read them.

The result is [brain-kit](https://github.com/sissythem/brain-kit): a small Go command called `brain`, a few Claude Code hooks and a set of skills. It holds no notes itself, which live in one git repository per compartment. The examples below use invented compartments, `acme` for an employer, `sidequest` for a side project and `home` for everything else.

## Compartments instead of one vault

A single vault would be simpler. Every note would carry an area and a project in its frontmatter, private notes would sit in a subtree with its own search index, and one installation and one login would be enough. That is a reasonable design for a person whose work and side projects may all be visible to every session, yet it organises the notes without controlling access: one missed tag, or one direct read of a file, shows a session everything. An employer's confidential work, a side project's intellectual property and private life have different owners and different risks, so keeping them in one place with labels was not enough.

For this reason a compartment is a set of physically separate things. Each has its own Claude config directory, holding the login, the plugins, the memory, a `CLAUDE.md` and a `brain.toml` manifest, together with a vault in its own git repository with its own remote and search index. Optionally it has its own git and GitHub identity, kept in a `compartment.env` file. The compartment also has a kind, which decides the skills it receives and where its content may go:

| Kind | Holds | Example |
|---|---|---|
| `work` | an employer's work | `acme` |
| `project` | a side project, possibly a business of its own | `sidequest` |
| `personal` | the person's own life and career | `home` |

A session picks its compartment through `CLAUDE_CONFIG_DIR`. When a compartment is created, a `.envrc` is written into each of its code folders, so that `direnv` sets the variable on `cd`. A config directory without a `brain.toml` is not a compartment: the hooks load no notes, and the skills stop when `brain path` fails. A mistake therefore leaves a session without its notes rather than writing them in the wrong place.

The desktop app and the IDE extensions do not read `.envrc`, which is the main gap in this arrangement. Two pieces close it. `brain run <name>` starts Claude with the compartment's profile from anywhere, and `brain guard` gives the default `~/.claude` the same hooks. A default-profile session that starts in a compartment's folder is then either given that compartment's brain or told it has the wrong profile and to leave the vault alone. The second behaviour is the default, since a session that loads the brain still keeps the default profile's login, plugins and memory, which is acceptable only where those do not matter for the separation. The cost of the whole approach is set-up: each compartment needs its own login and plugins, and each should be logged in with the account that is meant to own its data.

## What a session reads and writes

At the start of a session the vault is pulled and a hook prints, in this order, the top of mind (today's actions and the week's goals), the latest session note, the notes related to the current folder, the brain rules and the flow rules described below. Everything after that is the session's own responsibility, which is why the write-back is a skill and not an afterthought.

The `brain-persist` skill is run after each finished piece of work, decision or change of plan, and each run updates the same session note. The note starts with the state and the exact next step, leading with whatever failed or is blocked, and continues with what was done, the decisions with their reasons and sources, and the friction met on the way. It is written for a colleague who has to continue, not as a transcript. Since it is kept current, the conversation can be cleared at any time, and I prefer `/clear` to compaction for this reason: after a clear the hook prints the previous session's note in full, whereas after a compaction it can only print the current session's own.

Facts that a later session would otherwise rediscover go into `knowledge/` notes, updating an existing note in preference to adding a new one. A replaced fact is corrected or removed, and the outcome is recorded, because a stale note misleads an agent more than a missing one. When the session ends, the vault is committed, pushed and re-indexed. With `sync = "pr"` in the manifest, one pull request is opened per session instead, which suits a vault whose changes should be reviewed. Neither step fails the session when offline, and search uses [qmd](https://www.npmjs.com/package/@tobilu/qmd) when it is installed and falls back to `grep` otherwise.

## Rules about what may move

Each kind has fixed directions in which content may travel, and content moves only when the user asks for that item:

| From \ To | work | project | personal |
|---|---|---|---|
| **work** | | never | rewritten for the outside |
| **project** | never | | marked with its source |
| **personal** | only the item named | only the item named | |

Work and project do not meet in either direction, so that an employer's intellectual property and a side project's stay unmixed. Work reaches personal only after being rewritten for the outside, because the personal compartment is where a CV or an article is written, and those are read by anyone. In practice this means that no internal figures, customer or colleague names, internal tool or repository names or unreleased plans remain, and the note is marked with the compartment it came from.

The user is the only path between compartments. A session never reads another compartment's vault, since a move made by reading would be a decision nobody made. Instead, a session stages what should leave as a draft in its own `outbox/`, with the destination, the source and a status in its frontmatter. A fresh subagent, given the draft, the flow rules and the original sources rather than the session's own summary, then audits it against a checklist: the destination is allowed, nothing barred is left in, every statement can be traced to a source, and no secrets are present. The writer of a draft is the worst judge of what it leaks, which is why the audit is not done by the session that wrote it. Only on the user's word is the draft copied into the destination's `inbox/`, to be filed by a session of the receiving compartment. The start of every session lists both folders, so that a hand-over does not depend on anyone remembering it.

The rules themselves are printed by the start hook, worded for the compartment's kind, instead of being written into each profile's `CLAUDE.md`. As a result, an update to brain-kit rewords them for every compartment at once, and editing a profile's instructions does not change them. This follows the same reasoning as in my [monorepo post](/writing/monorepo-with-coding-agents): a rule that must always hold is better placed in a hook or a test than in a document the model may decide does not apply. Accordingly, an end-to-end test plants marker text in one compartment and checks that it appears in neither another compartment's start context nor its search results, while golden files compare the hook's output byte for byte for ten invented vaults, since that output is the context every session starts from.

## Workers and the weekly review

When several actions can proceed independently, `brain-dispatch` turns each into a worker. A brief is written in the vault, under `workers/`, stating a goal that can be checked, pointers to the context instead of copies of it, the constraints and a status section, and a separate Claude session is then started for it in a detached tmux session. The brief's status moves from `dispatched` to `working` and then to `blocked` or `done`, and `brain-collect` checks the finished work against reality before recording the outcome and stopping the session. A worker that changes code ends as `blocked`, awaiting review of its pull request, since a person reviews and merges. Beyond about three workers at once, a manager session is suggested over more hand-driven ones, and after a reboot the workers are resumed in their own conversations rather than started afresh.

The setup itself is improved by the `brain-dream` skill, which reads the friction sections of the session notes written since its last run. Whatever recurs, such as the same wrong assumption, the same explanation given twice or a step that is always forgotten, is grouped, and a concrete change is proposed from the second occurrence on: a knowledge note, a line in the profile's `CLAUDE.md`, or a change to brain-kit itself. Friction seen once goes on a watch list instead, since a single occurrence is an anecdote. Changes to brain-kit are kept apart from the compartment's content on purpose, because they have to outlive the compartment and must not carry anything from it. Only the proposals I approve are applied, and every run is recorded in the vault, even when nothing is approved.

## Where the design stops

Separation relies on every session following its rules, since a session can read any file the user can. A separate operating-system user per compartment, or a separate machine for work, would let file permissions enforce it, yet each of these sits outside brain-kit and can be added without changing it. Compartments logged in with the same account share that account's connectors and data retention, and the guard can only warn a session that started in the wrong profile, because a profile cannot be changed while it runs.

Brain-kit also does not decide where a vault is hosted. The remote of each vault is chosen by whoever owns the material, which for notes about an employer's work is usually the employer's policy. The design has been exercised by its tests and by my own use, and I have not measured how much a session gains from its notes.

<div class="callout">

## So, what should a second brain remember?

Writing notes down turned out to be the easy half. Most of the design went into deciding what a session must not be shown, and into placing that boundary in the layout of the folders, the hooks and the tests instead of in a prompt. For anyone who works for more than one owner, I would therefore start by deciding who may read each note, and only then decide what to keep.

</div>

## References

- [brain-kit](https://github.com/sissythem/brain-kit), with its [setup guide](https://github.com/sissythem/brain-kit/blob/main/docs/setup.md) and the [design record](https://github.com/sissythem/brain-kit/blob/main/specs/2026-11-23-compartment-model-design.md)
- [Claude Code: memory and CLAUDE.md](https://code.claude.com/docs/en/memory), Anthropic
- [qmd](https://www.npmjs.com/package/@tobilu/qmd)
