---
title: What I learnt about working with AI agents in 2026
description: At the end of 2026, most of what I have learnt about AI agents concerns the work around the model, from permissions and reviews to measurements and memory.
pubDate: 2026-12-31
tags: [ai-agents, claude-code, code-review, testing]
draft: false
---

Most of my code is now written using coding agents, and a large part of my work this year was also about putting agents into products. In both cases the model was rarely the part that needed the most design. The harder questions were what an agent is allowed to do, how its work is checked and what it knows at the start of a session. This post collects the answers I have so far, from a workflow platform that I have [described before](/writing/orchestrating-ai-agents-across-customers) and from a few open source projects built towards the end of the year.

## The model's share of an agentic system

The platform runs AI agents inside business processes for several customers. A model is used only in the steps where a judgement is needed, where it reads, computes and proposes a decision. Writing to an outside system is implemented in plain code further along the process, and a proposal with low confidence is sent to a person.

Letting an agent carry out the whole process would be quicker to set up, since every step written in code has to be built by an engineer and repaired when the system behind it changes. I would still pay that price wherever a wrong action has to be explained afterwards. The code that performs a write can be read and tested, whereas the reasoning that led a model to perform one is much harder to inspect.

I have applied the same division to my own tools. In [tiered-review](https://github.com/sissythem/tiered-review), an AI code reviewer, the model returns its findings as data and code decides whether a pull request may be approved. In [taintguard](https://github.com/sissythem/taintguard), which sits between an agent and its tools, a value taken from an email or a web page reaches a sensitive argument, such as the recipient of a message, only if it is proven trusted or a person approves that call. Trying to recognise malicious text would interrupt the person less often, however such a guess can be evaded. The cost of not guessing is more approval prompts, and a person who approves them without reading has no protection.

## Instructions, checks and memory

Written instructions make a large difference to the quality of an agent's work, particularly when they give the reason for a convention along with the convention itself. They remain guidance, which the model may decide does not apply. For this reason, matters of taste stay in instruction files and skills, where a miss costs a correction, while a rule that must always hold is moved into a permission, a hook or a test. For instance, denying an agent the read of a key file is much stronger than asking it not to open one.

Instructions also say little about the state of the work, since every session starts with no knowledge of the previous one. I built [brain-kit](https://github.com/sissythem/brain-kit) for this, which keeps notes in git and [separates them into compartments](/writing/second-brain-in-compartments), so that an employer's work, a side project and personal notes each have their own vault. A single vault would be simpler to set up and search, yet a label on a note does not stop a session from reading it. Separate folders still do not amount to access control, because a session can read any file that I can.

## Reviews by agents that did not write the code

For anything larger than a small change, I now use one agent to implement a piece of work and two others to examine it. The first reviewer reads the design and the diff, looking for holes and for complexity that is not needed. The second clones the branch afresh, runs every check and then breaks each safeguard on purpose to see whether a test fails. This is known as mutation testing, and a change that no test notices is called a survivor.

Asking the implementer to break its own work was not enough. While taintguard was being built, the second reviewer found five survivors in one piece and six in the next, together with a way past a check that neither the implementer nor the first reviewer had seen.

[exposure-check](https://github.com/sissythem/exposure-check), a tool that reports what a journalist's files might give away about a source, showed how little a large test suite can mean. Its first version for images passed all 666 of its tests, yet a fresh reviewer found images carrying a name or a file path for which it reported that nothing was found. Later, in the part that reads Word documents, 339 of 604 mutations survived. One cause was a test that took its cases from the table it was checking, so that a row deleted from the table also disappeared from the test. After a list of cases was written by hand and further tests were added, 56 of 732 mutations survived.

These reviews cost time and tokens, and they do not replace running the software. The approval prompt of taintguard, tried in an interactive Claude Code session, turned out to have its lines cut at the width of the terminal, although each value was meant to be shown whole. No automated run would have displayed that prompt to anyone.

## Thresholds set before the results

exposure-check can also read the draft of a story with a language model running on the journalist's own computer. Before any model had read the held-back drafts, the conditions for becoming the default were written down: at least 70% of the concerns found, at most one wrong flag per thousand words and under a minute for the same amount of text.

Four small models were each run three times on 20 drafts, and none passed. In its worst run, the strongest of them found 68.4% of the concerns, just short of the bar, while also raising about five wrong flags per thousand words. As a result, the tool has no default model, and anyone who wants a draft read has to name one. This is less convenient than a command that works straight away, but a default would suggest a level of reliability that was not measured. The drafts were invented for the test and the speeds come from my desktop's graphics card, so the figures should not be read as a general comparison of these models.

## What comes next

Several things are unfinished. exposure-check does not yet check PDFs and still has no default model, while taintguard only works as a proxy, with a mode that runs the agent loop itself still to be built. I also have no measurement of how much time agents saved me on any of these projects, so I make no claim about speed.

<div class="callout">

## A question for 2027

A reviewing agent can break a safeguard and report that no test noticed. Deciding which safeguards are needed, and what a tool should never claim, has so far stayed with me. How much of that can be handed over as well is what I would like to find out next year.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review)
- [taintguard](https://github.com/sissythem/taintguard)
- [exposure-check](https://github.com/sissythem/exposure-check), with its [decision log](https://github.com/sissythem/exposure-check/blob/main/design/decisions.md)
- [brain-kit](https://github.com/sissythem/brain-kit)
