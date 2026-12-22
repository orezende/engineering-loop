---
name: engineering-loop
description: Use when starting any software development task (bug, feature, epic, card, PBI, refactor, contract change between services) before planning, delegating to subagents, choosing models, or writing code
---

# Engineering Loop

## Overview

Judgment at the ends, machine in the middle. Maximum effort on discovery and spec, low effort in the automatic funnel, high again in review and proof. **Whoever decides is a strong model, whoever executes is Sonnet.** The loop runs per unit of work, the weight scales with the risk, and the round only ends with the acceptance criteria proven and the lesson recorded.

For the concept and the rationale, see `README.md`. This skill is the source of truth for execution.

## 1. Choose the regime by an observable predicate

| Predicate | Regime | Who decides |
|---|---|---|
| Bug or change in a few files of one repo, no external contract | **Micro** | the session |
| Feature in one repo, no external contract | **Light** | Opus |
| More than one repo, or a contract between services, or fiscal data, or irreversible | **Full** | Opus, with Opus critique in a separate agent |

When in doubt between two regimes, pick the heavier one. If you discover an external contract midway, move up a regime and say so.

- **Micro:** superpowers:systematic-debugging (if a bug), superpowers:test-driven-development, superpowers:verification-before-completion. No workflow. Any subagent follows the routing table. The proof (gate 9) is reproducing the original symptom and watching it disappear in the real app.
- **Light and Full:** follow `phases.md`, which has the pipeline, the args of each workflow and what the Light regime skips. Order: `workflow-spec.js` up to H1; `workflow-chain.js` with `stage: 'plan'` and then `stage: 'chain'`; merge and deploy; `workflow-close.js` with `stage: 'proof'` and then `stage: 'retro'`. The scripts do not read files: embed the templates (the bundled `templates/` directory) in `args.templates`.

## 2. Model routing (every agent, every regime)

Decision and adversarial critique are Opus (critique always in a separate agent from the author). Execution is Sonnet. Haiku and Fable are never used.

| Nature of the stage | Model | Effort |
|---|---|---|
| Decision: discovery plan, spec, plan, QA, architecture, contracts, plan amendment, retro | Opus | high to xhigh (xhigh in Full) |
| Independent adversarial critique: skeptic, spec critique, review lenses, retro adversary | Opus, agent separate from the author | high to xhigh |
| Refutation of the final spec and cross-service consistency | Opus, agent separate from the author | xhigh |
| Execution: collecting evidence, implementing, running build and tests, applying the plan, refuting a finding against its anchor, proving in the environment, git, knowledge base | Sonnet | low to high |

Haiku and Fable are not used, without exception: Haiku not even for git or the knowledge base, because the saving does not pay for the rework; Fable not even in the Full regime, because the decider is Opus. Declare `model` and `effort` on every `agent()`; Opus 5.6 defaults to `medium`, and its levels are not equivalent to those of 5.5. `CLAUDE_CODE_SUBAGENT_MODEL` must be unset.

## 3. Mandatory gates

1. **Intent:** superpowers:brainstorming before D1 (Light and Full).
2. **Evidence:** every claim carries `repo@sha7:file:line` and a confidence level, or `[CONFIRM]`. A negative result is recorded with the command and the search scope.
3. **Spec critiqued and refuted:** S2 destroys and rewrites; S3, another agent, refutes the final text without rewriting. What goes to H1 carries `openDefects`, `fixedWithoutRecritique` and `unrefuted` in plain sight.
4. **Consistency** across contracts (Full), only with all specs ready.
5. **H1, human ratification** of the design, the pending decisions, the open defects and the deploy order. No code before it.
6. **Green baseline** before changing anything; TDD inside each PR; an agent that edits never touches the build clone (in Micro, superpowers:using-git-worktrees with a directory outside the clone; in Light and Full, the worktree belongs to the integrator, under `args.wtRoot`). Parallel execution, red window, amendment and resume: `waves.md`.
7. **A stop goes to the decider, not to improvisation:** an executor question, a red wave and an invalidated task go to the plan decider inside the workflow. It amends the plan only with an anchor in the ratified spec; contract, H1 decision, scope and environment escalate to the human. A unit that stopped comes back through the `resume` returned in `failed`, never through a new worktree.
8. **Review:** Sonnet verifier (real numbers and acceptance matrix) → in Full, a panel of three Opus lenses with each finding refuted against its anchor → decider architect (refactoring plan, no code) → Sonnet executor (applies only the plan) → verifier checks that the diff stayed inside the plan.
9. **Proof:** an approved PR is not a delivery. Each acceptance criterion is proven in the environment after the deploy, with evidence observed at that moment and a verifiable identifier (`stage: 'proof'`). `notProven` not empty: the unit is not delivered.
10. **Retro:** every Light or Full round closes with `stage: 'retro'`. A lesson only enters with an event from the round; a patch to the skill or a template only with the user's ok; an accepted lesson becomes a gotcha entry in your knowledge base (or the project's CLAUDE.md).
11. **Failure is not silence:** an empty output requires a justification; a null output reruns once and then blocks.

## 4. Red flags: stop and fix

| Thought | Reality |
|---|---|
| "Haiku is enough for the mapping" | Mapping is the spec's evidence; an error there becomes rework. Sonnet. |
| "I'll critique the spec myself" | Rereading confirms, an adversary refutes. Another agent. |
| "S2 already critiqued it, the spec is done" | S2 rewrote it: the final text has a single author. S3 refutes before H1. |
| "One Opus reviewer reads the diffs" | Monolithic review. Verifier, lenses, refutation, architect, executor. |
| "The contract is obvious, I'll go on without H1" | A design without the owner's acceptance is a pending decision. |
| "The decider applies the fixes" | Opus typing pays the decider's price. Sonnet. |
| "It's Full, it deserves Fable" | The decider is Opus in every regime. Full's weight comes from the extra phases, not from the model. |
| "Empty grep, it doesn't exist" | Without a scope it is worth at most INFERRED. |
| "I'll open the PRs and see in CI" | Baseline before, verification with real numbers before opening. |
| "These tasks are independent, release them all" | Without disjoint `Files` and declared `Depends-on`, it is false parallelism. Use waves. |
| "Each executor commits its own" | Concurrent commits mix changes over a stale HEAD. Only the integrator commits. |
| "Disjoint files, so each one runs the suite" | One task's red TDD test breaks the other's validation. A wave executor runs only its own tests; suite and build belong to the integrator. |
| "The chain stopped, I'll answer and fix it in the worktree myself" | A coordinator who fixes by hand erases the evidence and the ledger. Run again with `resume`; the amendment belongs to the decider. |
| "The answer is obvious, the decider amends without an anchor" | Without an anchor in the ratified spec it is a new decision: it escalates to the human. |
| "I changed the type, tsc goes red for a bit and then closes" | An undeclared red window brings the wave down. `contract` with the consumers goes in the task. |
| "Tests green and PR approved, delivered" | A test proves the code, not the environment. Delivery is `notProven` empty. |
| "The round went well, I'll skip the retro" | Without an event the retro spends no agent. With an event, skipping it repeats the stop. |
| "The lesson is good, I'll apply it to the skill now" | The skill is the user's config. The retro proposes; the user approves. |
