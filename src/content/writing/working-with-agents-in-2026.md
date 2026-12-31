---
title: What I learnt about working with AI agents in 2026
description: What I learnt this year about working with AI agents, from the documents they read and the way work is delegated to them to review and the decisions I keep.
pubDate: 2026-12-31
tags: [ai-agents, claude-code, code-review, ways-of-working]
seoDescription: "What I learnt in 2026 about working with AI agents: documentation as memory, delegation, review and the decisions that stay with the engineer."
draft: false
---

Most of my code is now written using coding agents. When their output is poor, my first instinct is to correct it in the conversation, which fixes that one answer and nothing else. A more useful question, which I picked up from an engineer who builds agents, is what a team lead would do if a capable new colleague had made the same mistake. Usually the colleague was missing some context, or nobody had checked the work. Much of what I learnt this year follows from treating those two as the things to fix.

## Documentation as the agent's memory

An agent starts each session knowing nothing about the previous one, so whatever it should know has to be written where it will look. I keep that in files under version control rather than in a tool's built-in memory, since I can read them, correct them and take them to another tool. The notes are written while the work is in progress. As a result, a session can be cleared at any point and a new one can carry on from the notes, without relying on a long conversation being compressed correctly.

Records need their outcomes as much as their content. An agent that finds an old proposal has no way of knowing that it was dropped, and may well build it. A line saying that it was rejected, and why, prevents this. Keeping the notes true is a cost that does not go away, and it is higher than it looks, because a wrong note is followed with the same confidence as a right one.

The way the notes are written matters too. A long list of prohibitions uses up attention, whereas the reason behind a convention lets the agent apply it to a case the list did not foresee. However, written guidance remains something the model may decide does not apply. Anything that must always hold, such as which files may be read or which checks have to pass before a merge, is better enforced by a permission or a test.

## Delegation to several agents

A subagent knows only what its brief says, and the agent that sent it sees only what it reports back. Detail is lost in both directions. For this reason, I hand out work that is self-contained and has a clear answer, while design decisions and integration stay in one place. The brief states the goal, what has already been ruled out and what to return. When I want a second opinion, I leave my own conclusion out of it, since an agent that is told the answer tends to confirm it.

Running many agents at once is tempting, yet a handful working in rounds has served me better than a large swarm. Between rounds there is a natural point to read what came back and change direction, and a wrong assumption is caught before other work is built on it. Before anything is built, a cheap agent that can only read is often enough to find out what state the code is in and what a change would involve.

Not every step needs an agent at all. Where a task repeats in the same way, I would rather have a capable model work it out once and turn the result into ordinary code. Code is cheaper to run and behaves the same way every time, although somebody then has to maintain it when the task changes.

## Review by someone other than the author

The agent that wrote a change is poorly placed to judge it, so the review goes to a fresh one that is given the code and the standards but not the author's account of it. It is asked two questions, whether the change works and whether it needs to be that large. The second is easy to forget, and agents are very willing to add machinery that nobody has asked for.

Tests need the same suspicion. A large number of passing tests says little if none of them would fail when a safeguard is removed, and breaking the safeguard on purpose is a direct way to find out. None of this is free, since reviews take time and tokens, and they do not replace running the software and looking at what a user would see. I described one version of this arrangement in [a post on AI code review](/writing/ai-code-review-bottleneck).

## The decisions that stay with me

Agents work best when they can carry on without waiting. I ask them to pick the reasonable option, say which one and continue, and to stop only before something that is hard to undo, such as deleting data, publishing or spending money. They are also kept away from credentials and production access, which means building other ways for them to check their work.

What I hand over least is the shape of the main data and the key abstractions. Poor concepts make poor software, however quickly the code arrives, so I spend the most time discussing these before anything is built. It is also the part of the work that teaches me the system, and an agent can easily do so much of the thinking that the engineer learns very little.

<div class="callout">

## The test I hold myself to

I should be able to explain and defend the design with my laptop closed. When I cannot, I have accepted work that I do not yet understand, however well it runs.

</div>
