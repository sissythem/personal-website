---
title: What a year with AI agents taught me
description: At the end of 2026, most of what I have learnt about AI agents concerns the work around the model, from permissions and reviews to measurements and memory.
pubDate: 2026-12-31
tags: [ai-agents, claude-code, code-review, testing]
draft: false
---

In December I asked a coding agent to "make the article publish". It opened the pull request and then merged it, although I merge my own pull requests and had not asked it to do otherwise. The article was fine and I left it where it was. The sentence I had typed, however, could honestly be read either way, and nothing apart from the agent's reading of it stood between a draft and a public page.

Much of my year has looked like a larger version of that moment. Agents became capable enough to be handed whole pieces of work, and as a result the questions that took my time were about what happens around them: what they are allowed to do, who checks the result, how that check is known to work and what the next session remembers. What follows is what I would tell myself in January, drawn from a workflow platform I have [written about before](/writing/orchestrating-ai-agents-across-customers) and from the side projects I built with agents towards the end of the year.

## Most of an agentic system is ordinary software

The largest thing I worked on this year was a platform that runs AI agents inside business processes for several customers. Its design confines the model to the steps where a judgement is needed. An agent reads, computes and proposes a decision, while anything written to an outside system is done by plain code further along, and a proposal the model is not confident about goes to a person.

This costs something. Every deterministic step is code that an engineer has to write and keep working, and a system whose screens change will break a step until somebody repairs it. Letting the agent click its way through the whole process would avoid much of that. I would still choose the split wherever a wrong action has to be explained afterwards, since a reviewer can read the code that performs a write, whereas the reasoning that led a model to perform one is far harder to inspect.

The same division appeared in everything else I built. In [tiered-review](https://github.com/sissythem/tiered-review), my open source AI code reviewer, the model returns findings and code decides whether a pull request may be approved. In [taintguard](https://github.com/sissythem/taintguard), which sits between an agent and its tools, a value taken from an email or a web page reaches the recipient field of a message only when it is proven trusted, or when a person approves that call. It does not try to guess whether the text was an attack. The price is that the person is asked more often, and somebody who approves every prompt without reading it has removed the protection themselves.

## Instructions are not guarantees

I spent a fair part of the year writing down how I want agents to work, and the writing does help. An agent that is given the reasons behind a convention applies it far better than one given a list of commands. However, an instruction is still something the model reads and weighs. On one occasion I pointed two subagents at my own writing rules, and the draft that came back broke several of them.

For this reason, I now sort rules by what happens if they are broken. Matters of taste stay in instruction files and skills, where an occasional miss costs me a correction. A rule that must always hold is moved into something that does not depend on the agent agreeing with it, such as a permission, a hook or a test. Secrets are a good example, since asking an agent not to read a key file is much weaker than denying it the read.

Memory turned out to be the same problem seen over a longer period. Every session starts with nothing, so I built [brain-kit](https://github.com/sissythem/brain-kit), which keeps notes in git and [separates them into compartments](/writing/second-brain-in-compartments), each with its own vault and rules about what may move where. What a session must not be shown took more design than what it should remember. It also remains imperfect, because a session can read any file that I can, and only a separate operating system user or a separate machine would change that.

## Reviews by an agent that did not write the code

The working pattern I would keep above all others is small. One agent implements a piece of work from a written brief, and two others, neither of which has seen its reasoning, examine the result. One reads the design and the diff critically, looking for holes and for complexity that is not needed. The other clones the branch afresh, runs every check and then breaks each safeguard on purpose, to see whether any test fails. This is known as mutation testing, and a change that no test notices is called a survivor.

Asking the implementer to try to break its own work was not enough. While building taintguard, the fresh verifier found five survivors in one piece and six in the next, as well as a way past one of the checks that neither the implementer nor the critic had seen.

The clearest lesson came from [exposure-check](https://github.com/sissythem/exposure-check), a tool that reports what a journalist's files might give away about a source. Its first version for images passed all 666 of its own tests, and a fresh reviewer still found images carrying a name or a file path for which it reported that nothing was found. For a tool of this kind, that is the worst possible answer. Later, on Word documents, 339 of 604 mutations survived. One cause was a test that took its cases from the very table it was checking, so a row deleted from the table also disappeared from the test. A list of cases written out by hand fixed that part, and after further work 56 of 732 mutations still survived, which I report because a high test count had told me very little.

Such reviews are not free. They take time and tokens, and on one occasion the session ran out of context while both reviewers were still working. Neither do they replace running the thing. When I tried taintguard's approval prompt in an interactive session, Claude Code cut each line at the width of my terminal, which broke the promise that a value is shown whole. No automated test or reviewing agent had been in a position to see it.

## Gates set before the result is known

exposure-check also reads the draft of a story with a language model running on the journalist's own computer. I wanted to ship a default model, and before any model had read the test drafts I wrote down what it would have to achieve: find at least 70% of the concerns in them, raise at most one wrong flag per thousand words and take under a minute for the same amount of text.

Four small models were each run three times on 20 drafts, and none passed. The best of them found 68.4% of the concerns in its worst run, close enough that lowering the bar by two points would have been tempting, yet it also raised about five wrong flags per thousand words. The tool therefore has no default model, and whoever wants a draft read has to name one and is told not to rely on the result. This is a worse experience than a command that simply works. It is also an honest description of where the tool stands, and had the thresholds been chosen after seeing the scores, I suspect I would have found a way to pass.

The sample is small, the drafts were invented for the purpose and the speeds come from my desktop's graphics card, so the figures say little about other models or other machines. What I take from them is the order of the steps. Deciding what counts as good enough is much easier while there is nothing yet to defend.

## What I am taking into 2027

The side projects mentioned here are young and built by one person, and I have not measured how much time agents saved me on any of them. I therefore would not claim that this way of working is faster. What I can say is that it let me attempt more than I would have alone, and that the parts I am most confident in are the ones where something other than the author, whether a test, a reviewer or a threshold, was able to say no.

The question I have not answered is how much of the checking can itself be handed over. A reviewing agent can break a safeguard and report that nothing noticed, yet somebody still has to decide which safeguards are worth having and what the tool should never claim. For now, that somebody is me.

<div class="callout">

## Before handing an agent a piece of work

I would settle three things in advance: what it cannot do whatever it decides, who other than itself will check the result and what result would count as a failure. Each of these is cheap to write down before the work starts and awkward to add once there is something finished that I would like to keep.

</div>

## References

- [tiered-review](https://github.com/sissythem/tiered-review)
- [taintguard](https://github.com/sissythem/taintguard)
- [exposure-check](https://github.com/sissythem/exposure-check), with its [decision log](https://github.com/sissythem/exposure-check/blob/main/design/decisions.md)
- [brain-kit](https://github.com/sissythem/brain-kit)
