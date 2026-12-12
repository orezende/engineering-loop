# Loop phases (Light and Full)

The full prompts of each phase live in the bundled `templates/` directory (paths relative to the skill directory). Read with `Read` only the template of the phase you are about to assemble:
- Discovery, spec and consistency (D0 to C): `templates/discovery-spec-consistency.md`
- Plan, QA and chain (P, Q, I, V): `templates/plan-qa-chain.md`
- Workflow mechanics (runChecked, blast radius): `templates/workflow-mechanics.md`
- Discovery rule: `templates/discovery-protocol.md`

Subagents receive the prompt inline from the script and never look these pages up.

## Pipeline

Per PBI in parallel: D1 → D2 → D3 → S1 → S2 → S3. Barriers: K before the specs, C after. `workflow-spec.js` ends at H1; P, Q and the chain (`workflow-chain.js`) only run after H1; proof and retro (`workflow-close.js`) only after the deploy.

| Phase | Nature, model, effort | Output | Exit gate |
|---|---|---|---|
| D0 Dossier per repo | execution, Sonnet, high, cached per repo@sha | `00-dossier/<repo>@<sha7>.md` | NEVER/ALWAYS, owner, delivery mechanics |
| D1 Discovery plan | decision, Opus, high | `01-discovery-plan.md` + PLAN | AC matrix with no empty cell; premises P-n with the question that refutes them |
| D2 Discovery | execution, Sonnet, high | `02-discovery.md` + DISCOVERY | every Q with status and confidence; humanQuestions published |
| D3 Discovery skeptic | decision, Opus, high | Audit addendum + AUDIT | AUDIT applied to the JSON before S1 |
| K Pre-spec contracts | decision, Opus, high (only with more than 1 PBI) | section 0 of `00-consistency.md` | items merged into the PBI's Qs |
| S1 Spec v1 | decision, Opus, high | `03-spec.md` + SPEC | `[CONFIRM]` wherever an anchor is missing |
| S2 Critique + final spec | decision, Opus (new agent), xhigh | final spec, design card, `acceptance` | zero `[CONFIRM]` outside pending decisions; every criterion with an executable `howToProve` |
| S3 Refutation of the final spec | decision, Opus (new agent), does not rewrite | anchored defects | a blocking defect goes to the directed fix S2b (Full) or stays open for H1 (Light); a refuter with no output marks `unrefuted` |
| C Consistency | decision, Opus, xhigh | corrected specs, `00-consistency.md` | only with all specs; `deployOrder` crossed |
| H1 Human gate | the user and the owner of each affected repo | ratified decisions | each owner ratifies what touches their repo; `openDefects`, `fixedWithoutRecritique` and `unrefuted` read; estimate above 2x the card: renegotiate |
| P Plan | decision, Opus, xhigh | `04-impl-plan.md` | snippets checked against NEVER/ALWAYS; every task with `Part:`, `Files:`, `Depends-on:` and, if it changes a contract, `contract` with the consumers (`waves.md`); above 1.5x D2 goes back to H1 |
| Q QA of the artifacts | decision, Opus, xhigh, edits everything | corrections + `README.md` | junior-executable, linear, traceable; reverse grep of every changed symbol; `invalid` empty |
| I Implementation per part | execution, Sonnet: with a wave gain, wave executors (high) without commit and an integrator (medium) that commits, validates and opens the PR; without a gain, a single I (high) that commits; one worktree per unit (`waves.md`) | PR in the chain | green baseline; TDD; declared deviation |
| Chain decider | decision, Opus, xhigh, only when the chain stops | plan amendment or escalation | anchor in the ratified spec; 2 amendments per unit in Full, 1 in Light |
| V Verifier | execution, Sonnet, medium | real numbers, acceptance matrix | full suite, triage of pre-existing x new failures, `ciRan`; a criterion without a test is `no-proof` |
| L Lenses (Full only) | critique, 3 Opus agents, xhigh; a Sonnet refuter per finding | findings that survived | a finding is a falsifiable claim with an anchor; it only falls with an anchored counter-proof |
| R Architect | decision, Opus, xhigh | strict refactoring plan | writes no code; every finding and every `no-proof` becomes an item or a discard with a reason |
| E Executor | execution, Sonnet, high | additive commit | applies only the plan; the next V checks that the diff stayed inside it; in Full, the lenses reread E's diff (2 rounds at most) |
| X Proof | execution, Sonnet, high; Sonnet checker in Full | `05-proof.md` | after the deploy; evidence observed at that moment, with an identifier; `notProven` empty |
| Z Retro | decision, Opus, high; Opus adversary per lesson in Full | `06-retro.md`, proposed patches | a lesson only with an event from the round; a patch only with the user's ok |

**Light regime:** D0 from the cache; D1 and D2 in a single Sonnet agent guided by a short D1 from Opus; D3 becomes a spot-check of 5 citations; no K and C; S1, S2 and H1 kept; S3 only lists the defects for H1; no lenses; proof without a checker; retro without an adversary.

## Workflow args

Full schemas live in the scripts; here only what the coordinator assembles.

- **`workflow-spec.js`:** `{regime, preamble, outDir, repos[], templates: {d1, d2, d3, k, s1, s2, c}, pbis: [{id, slug, card}]}`. Returns, per spec, `acceptance`, `openDefects`, `fixedWithoutRecritique`, `unrefuted` and `ledger`.
- **`workflow-chain.js`, plan stage:** `{stage: 'plan', regime, preamble, outDir, templates: {p, q}, units: [{pbi, spec, dir, estimateD2}]}`. `invalid` or `backToH1` not empty: do not run the chain.
- **`workflow-chain.js`, chain stage:** `{stage: 'chain', regime, preamble, outDir, wtRoot, templates: {i, wave, v, r}, maxAmendments?, units: [{pbi, repo, clone, base, plan, spec, commands, parts, group?, resume?}]}`.
  - `wtRoot` is absolute and outside any clone; `parts` are the `plans[i].parts` of the plan stage (a human edit to Files, Depends-on or contract requires running the plan stage again); the dossier's NEVER/ALWAYS goes in `preamble`.
  - `commands: {install, suite, testByPath, build?, types?}` comes literally from the Delivery mechanics of the repo's dossier. No script assumes npm, jest or tsc.
  - `resume: {wt, head, part, doneBefore[]}` comes from `failed[i].resume` of the previous round; if it amended the plan, also pass `failed[i].parts` as `parts`.
- **`workflow-close.js`, proof stage:** `{stage: 'proof', regime, preamble, outDir, units: [{pbi, spec, dir, environment, deploy: {ref, at}, acs}]}`. `acs` is the spec's `acceptance`; `environment` says how to access it and what is allowed to be done; `deploy.at` is the deploy time.
- **`workflow-close.js`, retro stage:** `{stage: 'retro', regime, preamble, outDir, skillDir, templates: [paths], round: {spec?, chain?, proof?, humanCorrections?: [{gate, text}]}}`. `round` carries the workflows' returns as they came; `humanCorrections` is what the user or the owner changed at H1, at plan ratification or at final validation.

## After the chain: merge, proof and retro

1. `repos[i].approved` with `unproven` empty (or discarded with a reason by the architect): human validation and merge by `deployOrder`.
2. `failed[i]`: read the reason. Escalation: answer it or take it to the owner and record the answer before running. An answer that follows from the spec: a line `Answer: <text> (anchor: <spec section or repo@sha7:file:line>)` inside the task's section in `04-impl-plan.md`, which is what the executor reads. An answer that changes a contract, a decision or an acceptance criterion: in the Decisions section of `03-spec.md`, with who ratified it, and in the task. Then run the chain stage again with `resume`; the coordinator edits plan and spec, never the worktree's code. Amendment limit: the stop belongs to the plan; go back to the plan stage for the missing part.
3. After the deploy to dev, run the proof stage with all the `acceptance` criteria. A criterion not proven goes back to the decider (defect) or to the environment owner (access); the unit is only delivered with `notProven` empty.
4. Run the retro stage with the round's returns. Present the user with the lessons kept, with the literal patch; apply only what the user approves and record each accepted lesson as a gotcha entry in your knowledge base (or the project's CLAUDE.md).

## Discovery: what D2 must cover

1. Live context: `git fetch`, refs by sha, `gh pr list --state all` on the paths (30 days, any author), redone at K, at H1 and at step 0 of each stage.
2. Owner: CODEOWNERS or whoever merges most on the path, with the last 15 PRs. A precedent only counts if it is a MERGED PR accepted by the owner, read together with the later fixes; a CLOSED PR enters as a counterexample.
3. Parity with legacy is the default; a deviation requires production proof or the owner's written acceptance.
4. Blast radius: reverse callers of every changed shared symbol; consumers of the contract in the org.
5. A lib is read at the lock's version, not at master. Dependencies with a verified state, not from the board.
6. Estimate summed per unit against the card.

## Contracts between phases (JSON by schema)

- PLAN `{file, questions[{id, critical, source}], premises[], matrixEmptyCells}`
- DISCOVERY `{file, refs[], questions[], findings[], premises[], contracts[], dependencies[], blastRadius[], inFlight[], humanQuestions[], risks[], estimate, emptyBecause?}`
- AUDIT `{invalidated[], corrected[], newQuestions[], confidenceChanges[]}`
- SPEC `{file, resolved[], decisions[], legacyDeviations[], designCard, delivery, libBumps[], remainingRisks[], contractPoints[], pendingConfirm, acceptance[{id, text, howToProve, needsEnvironment}]}`
- REFUTATION `{defects[{id, excerpt, defect, evidence, blocking}], emptyBecause?}`
- RESULT `{done, branch, prUrl, buildPass, testsPass, ciRan, deviations[], notes}`; PLAN, PREP, EXEC, INTEGRATION, DECISION, VERIFICATION and FINDINGS as defined in `workflow-chain.js`; the proof and retro schemas in `workflow-close.js`

The script is the only channel between phases: it injects the JSON summary into the next prompt; the markdown carries the full content.

## Artifacts

```
<epic>/
  00-dossier/<repo>@<sha7>.md
  00-human-pending.md
  00-consistency.md
  README.md
  06-retro.md
  <pbi>-<slug>/01-discovery-plan.md 02-discovery.md 03-spec.md 04-impl-plan.md 05-proof.md
```

## Script tests

`cd <skill directory>/tests && node --test`. The tests run the three workflows with simulated agents. If you changed a script: run them before using it.

## Contract change between services

The default is compatible in three steps, and the `deployOrder` of phase C reflects them: (1) consumers start tolerating the new field being absent or present; (2) the producer starts emitting it; (3) only then does the field become required. A compatibility break in a single step requires the owners' written acceptance at H1.

## Chained PRs (inside one repo)

Open a chain when the repo's change goes past 400 changed lines or one block of the plan; below that, a single PR.

```bash
git fetch origin && git checkout -b part-1 origin/main
gh pr create --base main --head part-1 --title "Part 1: <scope>"
git checkout -b part-2 part-1
gh pr create --base part-1 --head part-2 --title "Part 2: <scope>"
```

Merge from the bottom up; after each merge, `git merge origin/main` into the next one and `gh pr edit <n> --base main`. Never force-push with a PR open. Across repos, the merge order follows the `deployOrder` of phase C and goes in the body of each PR.
