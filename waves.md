# Waves: parallel executors without collisions

Source: `soumatheusgomes/vibe-coding-toolkit`, `templates/rules/parallel-subagent-driven-development.md`, adapted to the loop and criticized by two rounds of adversarial agents. `workflow-chain.js` implements this rule; where the two diverge, the script wins and this text must be fixed.

Parallelizing executors breaks in three ways: two agents edit the same file and one erases the other; two agents commit together over a stale HEAD; one agent's test, type or build contaminates another's in the same tree. The wave removes all three through structure, not through care.

## When to use

A part uses waves when some wave has two or more tasks and the number of waves is at most two thirds of the number of tasks. Otherwise it proceeds with a single executor I, which is cheaper: each wave pays for an integrator with the full validation. The threshold is a heuristic, adjustable. A single executor that stops midway returns the tasks it committed; the decider amends and the rest of the part proceeds in waves.

The install, build, type-check, suite and test-by-path commands come from `units[i].commands`, copied from the repo's dossier. Where this text says "full validation", read the build, types and suite of that repo.

The script puts into the same group the units of the same repo and those with the same `group`, and runs each group in series, in the order of `args.units`; different groups run in parallel. Two units of the same repo with overlapping `Files`: the second receives a `base` equal to the branch of the first one's last part. Lib and consumer: same `group`, lib first. The chain stage does not publish, so the consumer's plan starts with a solo task that installs the package from the lib's tip (in Node, the `npm pack` tarball from the lib's worktree); the published version enters only after the lib's merge.

## Marking in phase P

Every task in the plan declares:

- **`Part:`** the branch and PR it belongs to.
- **`Files:`** literal paths, relative to the repo root, that it creates, changes or deletes, including tests, fixtures and snapshots. A glob only for a new directory created by the task, and it conflicts with any path under the same prefix.
- **`Depends-on:`** ids of the tasks whose output it consumes, or `none`. A dependency on a task from an earlier part is already satisfied.
- **`contract`** (only when the task changes an exported symbol, signature, enum, schema or shape): `[{symbol, consumers[]}]`, with every code and test file that stops compiling or passing, found by reverse grep at the pinned ref.

`Files` missing, containing `?`, or with an absolute path: solo wave, and no task goes past it. Paths are compared without `./` and without `//`. A forward dependency, an unknown id or a repeated id makes the plan invalid and sends it back to Q.

## Red window

Changing a contract leaves the suite red until the last consumer is adjusted. The script computes this from `contract` (`windowsOfPart`):

- consumer in the task's own `Files`: there is no window;
- consumer in the `Files` of another task of the same part, in the same wave or a later one: the waves between the producer and the one that adjusts the consumer are the **red window**. In them the integrator commits and runs only the by-path tests of the wave's `Files`; the full validation returns in the wave that closes the window. The last wave of the part is never red: each PR closes green;
- consumer with no owner in the part, or only in a task before the producer: invalid plan (`waveError`), back to Q.

A red wave outside a window is a consumer the plan did not list: it goes to the decider, which writes the repair task.

**Global-effect file:** `package.json`, lockfile, `tsconfig*.json`, `jest.config.*`, `vitest.config.*`, `pyproject.toml`, `requirements*.txt`, `conftest.py`, `pytest.ini`, `setupFiles` and `globalSetup` files, `.cdsrc*.json`, `mta.yaml`, `*.mtaext`, any `*.cds`, seed CSV, `_i18n/*`, migration, `.env*`, linter and formatter configuration. A task that touches one of them runs in a solo wave and is the only one that may run an installer or a generator.

An artifact ignored by git (`coverage`, `.nyc_output`, `gen`, `@cds-models`, `dist`, `mta_archives`) does not count as a touched file. A generated and versioned artifact counts and must be in the `Files` of the task that regenerates it.

The `## Waves` section of the plan is not written by P: the script computes the waves, and Q copies them into the plan and returns the final parts.

## Wave formation

A pure function in the script (`formWaves`), never an agent's judgment. Two tasks fit in the same wave if, and only if:

1. neither is in the other's `Depends-on` chain, not even transitively;
2. their `Files` sets are disjoint, compared by prefix;
3. both belong to the same part. Waves never cross parts.

## Execution

The coordinator decides; the mechanical steps belong to a **Sonnet integrator, effort medium**.

1. **One worktree per unit**, at `<wtRoot>/<repo>/<pbi>`, with `wtRoot` absolute and outside any clone. The first part creates the worktree with `git -C <clone> worktree add -b <branch> <wt> <base>`, runs the real install (no dependency symlinks) and the baseline. The following parts open with `git switch -c <branch>` in the same worktree, reinstall only if a dependency manifest or lockfile changed, and the green at the end of the previous part counts as the baseline. A resumed part creates nothing: it checks the branch and HEAD of the existing worktree and discards the dirt left by the dead round.
2. **Wave executors** go out together, in a single `parallel()`, each with the worktree path, its own `Files` and the section of its task in the plan. The dossier's NEVER/ALWAYS goes in `args.preamble`. The wave executor:
   - edits only the files in its `Files`;
   - runs only the tests of its own `Files`, by path, with the `testByPath` it received;
   - never runs `git add`, `commit`, `stash`, `checkout`, `switch`, `restore`, `reset`, `clean`, `merge`, `rebase`, `pull` or `push`; never runs a dependency installer; never runs a pathless suite, the project's type-check, build, `cds build`, `cds watch`, `cds-typer`, lint or formatter outside its own files, `--watch`, snapshot `-u`, a server, a stub or docker;
   - treats a failure in a test outside its `Files` as someone else's: records it in `notes` and does not fix it. A test in its `Files` that fails from a compile error in a file outside them: runs again once; if it persists, returns `done=false` with the file in `notes`, without editing;
   - returns `filesTouched` from its own edits, never from `git status`, and puts an ambiguity question in `question`, without editing anything.
3. **The integrator checks through git**, not through reports: `git status --porcelain` minus the union of the wave's `Files`. A path outside the union invalidates whoever declared it, or the whole wave if nobody declared it; a path in B's `Files` touched by A invalidates A and B. Every task of the wave appears exactly once, in `committed` or in `invalidated` with a reason (`null-executor`, `collision`, `outside-files`, `done-false`, `question`); the script checks the partition and stops if any task is missing.
4. An invalidated task loses all its files (`git checkout --` on the tracked ones, `git clean -f --` on the new ones), never just one.
5. The integrator **commits per valid task**, in the wave's order, with `git add --` of the intersection between the task's `Files` and the status, rereading HEAD before each commit. Never `git add -A` with a wave open.
6. With the commits made, it runs the full validation once (in a red window, only the wave's by-path tests). Red: it reapplies the commits one by one until it finds the first red one and returns the guilty commit. The integrator never fixes: the stop goes to the decider.
7. **After the last wave**, the integrator pushes and opens the PR with the numbers from the last integrator.
8. **Review** (gate 8): once per unit, over the diff of the whole chain (`git diff <base>...<tip>`), in the unit's worktree. No review agent uses `isolation` or the clone. The worktree is only removed after the review is approved.
9. The epic's ledger gets one write per wave. The knowledge base only at the end of the task, in a batch.

## Stop, decider and amendment

A wave executor calls `agent()` directly, without `runChecked`. `null-executor` and `collision` come back serialized in the next wave, once. Everything else is a stop: an executor question, `outside-files`, `done-false`, a repetition of the same task and a red wave outside a window.

A stop does not bring the unit down: the integrator cleans the invalidated task, commits the valid ones, and the script calls the **plan decider** (Opus, xhigh) with the literal stop, the committed tasks and the pending ones. The decider:

- **amends** when the answer follows from the spec ratified at H1, with a mandatory anchor: it writes the section `Amendment n: <id>` in the plan with the task's complete package and returns the full list of the part's tasks not yet committed. The script redoes the waves and proceeds;
- **escalates** when the answer changes a contract between services, a ratified decision, the scope or an acceptance criterion, or depends on an environment, a credential or a person. The unit stops with the literal question.

An amendment without an anchor, without tasks, or with a level other than `plan` is treated as an escalation. The limit is 2 amendments per unit in Full and 1 in Light (`args.maxAmendments`); once exceeded, the unit stops. Every amendment appears in the PR body and in the return (`amendments`), for the human to read at validation.

## Resume

A stopped unit returns `failed[i].resume = {wt, head, part, doneBefore}` and, if there was an amendment, the already amended `parts`. With the question answered and recorded in the spec or the plan, run the chain stage again passing `resume` (and `parts`) in the unit: earlier parts are skipped, the existing worktree is reused, tasks in `doneBefore` do not rerun. Never delete the worktree and never fix by hand before resuming.

A unit's failure does not bring the others down: the return separates approved `repos` from `failed`. A unit of a `group` whose predecessor failed does not run.

## File collisions

Independent tasks that need the same file go into consecutive waves, never into parallel worktrees: it costs one more wave and leaves no conflict to resolve. `isolation: 'worktree'` only applies when the session runs inside the target repo; otherwise the integrator creates the worktree.

## What does not change

Model and effort follow the routing table. The executor's contract stays the same: ask first if ambiguous, TDD, declared deviation, explicit status. The wave changes only how many tasks run together and who commits.
