# Engineering Loop

A development process with agents that spends attention where judgment is needed and leaves the mechanics to the machine. It applies to all development work: bug, feature, epic, card, PBI, refactor and contract change between services.

It is a skill for Claude Code that orchestrates subagents with the Workflow tool.

The rule fits in one line: **whoever decides is Opus, whoever executes is Sonnet, and the effort is asymmetric.** It is maximum at the start, low in the middle, high again at the end, and the round only ends with the acceptance criteria proven in the environment.

`SKILL.md` is the source of truth for execution and this file is the overview.

## Requirements

- Claude Code with the Workflow tool (multi-agent workflows).
- The superpowers plugin. Skills referenced: brainstorming, test-driven-development, systematic-debugging, verification-before-completion, using-git-worktrees.
- Node.js 18+, only to run the tests.
- The `gh` CLI, for the PR steps.

## Install

```bash
git clone https://github.com/orezende/engineering-loop ~/.claude/skills/engineering-loop
```

Claude Code picks it up as a personal skill, and it triggers on development tasks. Optionally, add a line to `~/.claude/CLAUDE.md` asking that every development task start with the engineering-loop skill.

## The effort curve

```mermaid
xychart-beta
  title "Judgment effort per phase (relative)"
  x-axis ["Discovery and spec", "Plan and QA", "Implementation", "Automatic funnel", "Review", "Deploy", "Proof", "Retro"]
  y-axis "Effort" 0 --> 5
  bar [5, 4, 2, 1, 4, 1, 3, 2]
  line [5, 4, 2, 1, 4, 1, 3, 2]
```

| Moment | Phase | Effort | Who pays | Why |
|---|---|---|---|---|
| Start | Discovery and spec | **Maximum** | Opus decides and critiques, Sonnet collects evidence, you ratify | A false spec and a divergent contract are the most expensive errors later and the cheapest on paper |
| Transition | Plan and QA | **High** | Opus | A gap in the plan becomes an improvised decision in the executor's hands |
| Middle | Implementation | Controlled | Sonnet | The judgment was already spent; what remains is discipline: TDD, baseline and declared deviation |
| Middle | Automatic funnel | **Low** | Machine: build, types, tests | Mechanical defects come out almost for free; not spending attention here is deliberate |
| End | Review | **High again** | Sonnet verifier, Opus lenses, Opus architect, Sonnet executor | Last line of defense before production |
| Exit | Deploy | Low | Consequence | If the deploy is hard work, an earlier filter failed |
| Closing | Proof | Medium-high | Sonnet in the environment | An approved PR is not a delivery: each criterion is proven after the deploy |
| Closing | Retro | Medium | Opus proposes, you approve | A lesson only enters if there was an event in the round |

**How to read the middle of the curve:** low effort in the middle is a sign that the funnel works. If the middle is expensive, with people putting out fires, the cause is at the start, in a weak spec or plan, not in the middle.

## The flow

```mermaid
graph TD
  subgraph spec["workflow-spec.js: paper before code"]
    D["D0 to D3: dossier, discovery plan, discovery, skeptic"] --> K["K: pre-spec contracts"]
    K --> S["S1 spec, S2 critique and rewrite, S3 refutation"]
    S --> C["C: consistency across specs"]
  end
  C --> H1{{"H1: you ratify design, decisions and open defects"}}
  subgraph chain["workflow-chain.js: plan and code"]
    P["P plan and Q QA"] --> I["I: executors in waves, integrator commits"]
    I --> V["V verifier: real numbers"]
    V --> L["L: 3 Opus lenses, Full only"]
    L --> R["R architect: refactoring plan, no code"]
    R --> E["E executor: applies only the plan"]
  end
  H1 --> P
  I -. "stop" .-> DEC["Opus decider: amends with an anchor or escalates to you"]
  DEC -. "resume" .-> I
  E --> M["Merge and deploy, in deployOrder"]
  subgraph close["workflow-close.js: proven delivery"]
    X["X proof in the environment"] --> Z["Z retro"]
  end
  M --> X
  Z -. "patch only with your ok" .-> SK["skill and templates"]
```

The loop's return points are few and explicit: H1, the stop that goes to the decider, the review sending work back to the executor, and the proof sending back a criterion that was not proven.

## Three regimes, chosen by risk

| Observable predicate | Regime | What runs |
|---|---|---|
| Bug or change in a few files of one repo, no external contract | **Micro** | Directly in the session: debugging, TDD and verification. No workflow. |
| Feature in one repo, no external contract | **Light** | Lean pipeline, without K, C and lenses |
| More than one repo, a contract between services, fiscal data or something irreversible | **Full** | The whole pipeline |

When in doubt, pick the heavier regime. Full weighs more because of the extra phases (K, C, directed fix S2b, lenses, the proof checker and the retro adversary), not because of the model, which is Opus in both.

## Model routing

| Nature | Model | Effort |
|---|---|---|
| Decision: discovery plan, spec, plan, QA, architecture, contracts, amendment, retro | Opus | high to xhigh |
| Adversarial critique: skeptic, spec critique, refutation, lenses, retro adversary | Opus, always in an agent separate from the author | high to xhigh |
| Execution: evidence, implementation, tests, applying the plan, proof, git, knowledge base | Sonnet | low to high |

Haiku and Fable are never used. Whoever thinks does not type: the architect writes the plan and the Sonnet executor applies it.

## Where the human steps in

1. **H1:** ratifies the design, the pending decisions, the open defects and the deploy order. No code comes out before this.
2. **Escalations:** a question that changes a contract, a ratified decision, the scope, the environment or a credential goes up to you.
3. **Merge:** human validation of what the review approved.
4. **Retro:** approves or rejects each patch proposed to the skill.

## Gates that are not negotiable

- Every claim carries `repo@sha7:file:line` with the confidence level, or stays `[CONFIRM]`.
- Whoever critiques is never whoever wrote.
- The baseline must be green before changing anything, and TDD applies inside each PR.
- The agent that edits works in a worktree outside the build clone. Only the integrator commits.
- Delivery is `notProven` empty in the environment, not green tests.
- An empty output needs a justification; a null output reruns once and, if it repeats, blocks.

## Running the tests

```bash
cd tests && node --test
```

The tests run the three workflows with simulated agents.

## Files

| File | Role |
|---|---|
| `SKILL.md` | Regimes, routing, gates and red flags |
| `phases.md` | Phase-by-phase pipeline, args of each workflow and JSON contracts |
| `waves.md` | Parallel execution without collisions: waves, red window, decider and resume |
| `workflow-spec.js` | Discovery up to H1 |
| `workflow-chain.js` | Plan, QA, PR chain and review |
| `workflow-close.js` | Proof and retro |
| `templates/` | The phase prompts the scripts receive through `args.templates` |
| `tests/` | The three workflows with simulated agents: `cd tests && node --test` |
| `LICENSE` | MIT license |

## License

MIT.
