# Templates: plan, QA and chained PRs

Full prompts for phase P (implementation plan), phase Q (final QA), gate H1 and the implementation chain (RULES block, wave executor, PR implementer, chain verifier). The coordinator reads this file after H1 and embeds each template in `args.templates` of the chain workflow (`p`, `q` for the plan stage; `i`, `wave`, `v`, `r` for the chain stage).

Placeholders are written as `<...>`. The file is self-contained and carries the shared block. Schemas and the budget check are in `workflow-mechanics.md`.

## Shared block (injected in P and Q)

```plain text
PBI <pbi> - <focus of the PBI in one sentence, with the main technical points>
Work item context (read first): <consolidated context file>
Local repos (READ-ONLY, never modify anything inside them; some have a dirty working tree):
- <repo 1> @ <ref> <sha7> (<role in the flow, relevant branches and PRs>)
- <repo N> @ <ref> <sha7> (<role in the flow, e.g. legacy that will be switched off>)
Repo dossiers (read before exploring; only investigate what the dossier does not answer): <epic>/00-dossier/<repo>@<sha7>.md
Key precedent: <precedent> (equivalent migration already approved and MERGED by the owner; use its PRs and branches as a reference for shape, including the later fixes listed here: <fixes>). Counterexamples (closed PRs on the same topic and the review objections): <closed>
Lessons from the knowledge base (project=<project>): <relevant lines, name + summary>
Output directory (the only place you may write): <epic>
Convention: English, no em dashes (use comma, colon or hyphen), clean markdown. Cite evidence as repo@sha7:path:line.
```

The "lessons" line comes from querying your knowledge base (if any) for lessons on this project and injecting the relevant ones in the shared preamble. Drop the line if there is no knowledge base.

## Gate H1: ratification before the plan

The spec workflow ends at `00-human-pending.md`, and the user ratifies with the repo owner:
- The design card of each PBI accepted by the owner (or adjusted). Without acceptance, no plan.
- Pending decisions: each with an owner and a recommendation, consolidated in `00-consistency.md` and in `README.md`.
- The discovery estimate against the card's: above 2x, renegotiate scope with the product owner before the plan. Large gaps tend to show up only when the plan is written. The gate is reapplied to the plan: a total above 1.5x the D2 estimate or above 2x the card goes back to H1 before any PR is opened (budget check).
- In-flight PRs: redo `gh pr list --state all --search "<paths>" created:>=<date of the search in K>` and record it in `00-human-pending.md`. A new overlapping PR is a blocking humanQuestion.
- PBIs with an irreversible "needs environment" AC only proceed with the access guaranteed; otherwise they are marked "blocked by environment".

Ratifying the pending decisions is the highest-leverage point of the loop: the decisions ratified here are the ones the `RULES` block orders to be adopted during implementation.

## P. Implementation plan (one per PBI)

Goal: turn the final spec into an ordered, tagged plan (Part, Files, Depends-on) executable without judgment. Target audience declared in the prompt: "a junior dev who has never seen these repos, delivering with architect quality". Inputs: final spec, `00-consistency.md`, discovery, dossier. Output: `04-impl-plan.md`. Plans are large on purpose, because they carry everything the executor needs: snippets, commands, conventions and pitfalls.

```plain text
Write the IMPLEMENTATION PLAN for PBI <pbi> from the FINAL spec <epic>/<pbi>-<slug>/03-spec.md (also read <epic>/00-consistency.md, 02-discovery.md and the dossier <epic>/00-dossier/<repo>@<sha7>.md).
<shared block>
Decisions ratified at H1: <list>

Write <epic>/<pbi>-<slug>/04-impl-plan.md. Target audience: a JUNIOR dev who has never seen these repos, delivering with architect quality. Plan rules:
- ORDERED AND TAGGED: numbered tasks in topological order (none depends on a later one), each small (30 min to 2h). Every task declares `Part:` (the PR and branch it belongs to), `Files:` (literal paths it creates, changes or deletes, including tests, fixtures and snapshots; a glob only for a new directory exclusive to the task) and `Depends-on:` (ids or `none`). Uncertain field: write `?` and the task becomes a solo wave. A task that touches a global-effect file (package.json, lockfile, tsconfig, test config, test setup, framework config, deployment descriptors, schema definitions, seeds, i18n, migrations, .env, lint config) is marked `solo`. The `## Waves` section is not yours: the script computes it and Q writes it
- CONTRACT: a task that changes an exported symbol, signature, enum, schema or shape declares `contract` (symbol and consumers), with every code and test file that stops compiling or passing, found by reverse grep at the pinned ref (command in the plan). Each consumer goes in the Files of the task itself or of a task of the same part, in the same wave or later. Never write "the build stays red until task X": declare the contract and the script handles the window
- Install, build, type-check, suite and test-by-path commands: copy the literals from the dossier's Delivery mechanics; do not presume npm, jest or tsc
- Each task has: a 1-sentence goal; EXACT files to create/change (full paths verified in the discovery via git show); explicit TDD (first write test X in <path> with these cases, run it with this command, see it fail, implement, see it pass); code snippets or concrete signatures where the shape matters (contracts, DTOs, schemas); a literal verification command and the expected result; an unambiguous done criterion
- Mandatory conventions the junior does not know: repeat in the plan the essentials of the target repo's AGENTS.md and the pattern of the precedent <precedent>'s PRs as a shape reference
- Every snippet goes through the dossier's NEVER/ALWAYS list before it leaves (forbidden library imports, any, arity, composition index files, comments). The absence of a file that a pattern would expect is a question ("is it deliberate?"), never a task.
- Chained PR strategy mirroring <precedent> (small branches, base <release branch>), with a suggested name per PR and a strict merge order; each PR compiles in isolation, and the dossier's CI triggers (base branches) say whether the chained PR will get a check
- Verification checkpoint at the end of each block (build + module tests + tsc --noEmit when the runner does not type-check)
- If the spec carries libBumps, the first task is the isolated bump + clean install + tsc --noEmit, with the expected result; published or peersOk false blocks the plan
- If the dossier says CI does not trigger for a chained base, each stage runs locally the literal CI command (copied from the workflow, including tsc --noEmit and the e2e glob) and attaches the output in notes
- Hours per task; the total goes in the structured output
- Known pitfalls from the discovery with an explicit instruction on how not to fall into them
No "adjust as needed" or vague steps: if the spec does not close a detail, the plan says exactly where to stop and which question to ask, with the literal question. Return the structured output: file, hours (sum of the hours per task) and parts[{id, branch, base, scope, tasks[{id, files[], dependsOn[], solo, contract[{symbol, consumers[]}]}]}].
```

Do not cut: the ban on "adjust as needed" and the per-task package (exact files, explicit TDD, literal command, done criterion). Also keep the check of snippets against NEVER/ALWAYS: in practice a plan can instruct a forbidden deep import or an `any`, and can treat the deliberate absence of an index file as a gap.

## Q. Final QA of the deliverables

Goal: the last line of defense before execution, with edit power over all deliverables. Output: direct corrections in the files plus the `README.md` index (reading order, execution order, status of pending decisions).

```plain text
Final quality review of the deliverables in <epic> (you may edit the files to fix what you find):
- <epic>/<pbi>-<slug>/ (01-discovery-plan, 02-discovery, 03-spec, 04-impl-plan) for each PBI
- <epic>/00-consistency.md and <epic>/00-dossier/

Checks, with direct correction when one fails:
1. Junior-executable: walk each 04-impl-plan.md task by task simulating a junior; any step that requires knowledge not given in the plan itself or in the spec, fix by adding what is missing. Cited file paths must exist in the repos (or be clearly marked "create"). Shell variables used in commands must be defined.
2. Order: no task depends on a later one; checkpoints present, including tsc --noEmit when the runner does not type-check.
2b. Waves: every task has Part, Files and Depends-on; the Files paths exist in the repo or are marked create; no wave mixes parts; a global-effect file only in a solo task. Copy to `## Waves` the waves computed by the script. If the script reports waveError (forward dependency, unknown or repeated id), fix Depends-on. Return the final parts of each plan in the structured output (plans[{file, parts}]).
2c. Contract and red window: for each symbol that any task changes, declared in `contract` or not, run the reverse grep over code and tests at the pinned ref; each file hit must be in consumers and in the Files of a task of the same part. Simulate the whole suite at the end of each wave outside a red window, not just the task. waveError for a consumer with no owner: add the task or the file.
3. Traceability: each acceptance criterion of the work items (context: <context file>) is covered by the spec AND by a task of the plan; each Q of the ledger has a status; each D-n cites F-n. If something is missing, add it.
4. Consistency: the plans respect <epic>/00-consistency.md and the ratified decisions.
5. Repo rules: every snippet conforms to the dossier's NEVER/ALWAYS list.
6. No em dash in any file (replace with comma, colon or hyphen).
7. Create <epic>/README.md: index of the documents, reading order, execution order of the PBIs and the status of each pending decision.
Return: the list of corrections made per file and the final verdict per PBI (ready or pending, with which items).
```

Do not cut: check 1 (junior simulation with path verification) and check 3 (traceability criterion -> spec -> task). They are the only ones that catch content gaps; the others catch form.

QA typically finds small but fatal executability gaps: a missing `git add -A` before a merge commit, a directory whose real name differs from the one in the plan, a type error only the type checker sees, a value that exceeds a byte limit, and shell variables never defined.

## Implementation: chains of stacked PRs with independent verification

Each plan becomes its own implementation run with the same mechanics: a `CHAIN` of stacked PRs (branch, base, plan tasks), a strictly sequential `for` (each branch is the base of the next), one implementer agent per PR and an independent final verifier. Execution agents are Sonnet; the decider in the middle of the chain is Opus.

**Implementer rules:** the literal `RULES` block below. Each implementer executes the tasks EXACTLY as written, with the `deviations` field of the result schema as a valve: a deviation is allowed, but declared with the reason.

**Cards and handoff:** each stage receives from the previous one `{ branch, prUrl, notes }` (with `notes` truncated to 400 characters), opens or updates the PR via `gh pr create` or `gh pr edit` referencing the card (e.g. `AB#<pbi>`, the syntax that links a PR to a work item in Azure DevOps; use your tracker's equivalent), and the final verification updates the card with the full list of PRs in merge order, build and test results, decisions adopted and remaining effort zeroed.

**The chain verifier** is an agent whose only job is to distrust the previous work, with a fixed script: check that each remote branch contains its base (`git rev-list --count`), run install, build and the FULL suite at the tip of the chain reporting real numbers, triage failures (first check whether they are pre-existing on the release branch), check the PR bases on the git host, ensure a real CI run at the tip, check the traceability of acceptance criteria and update the card.

**CI that does not trigger on a stacked PR.** If the dossier indicates that CI only runs for certain bases, each stage runs the literal CI command locally and attaches the output in `notes` (`ciRan: false`). The verifier opens a temporary draft PR of the tip against the supported base, or uses `workflow_dispatch`, to obtain a real check, and closes the temporary PR afterwards.

**Role of the verifier.** The verifier (Sonnet) does not change business logic and returns it by fast feedback; whoever fixes it is the executor, from the architect's plan. A small, mechanical, declared correction (dependency, test glob, lockfile) may be additive by the verifier; any logic change goes back to implementation.

### PR implementer (one stage of the chain)

RULES shared by all implementers (inject in each prompt):

```plain text
NON-NEGOTIABLE RULES:
- Working worktree: <worktree> (repo <org>/<repo>). NEVER touch the main checkout <main checkout>.
- Commits ALWAYS with your commit identity: git -c user.name="<author>" -c user.email="<email>" commit ... <and your repo's trailer rules, e.g. NEVER add Co-Authored-By>.
- ZERO comments in the produced code. Do not use em dashes anywhere (texts, PRs, commits); use comma, colon or hyphen.
- TDD as in the plan: write the test first, see it fail, implement, see it pass. The literal commands are in the plan.
- If npm install fails with 401/403, run <registry login command> and try again.
- If pre-push hangs or runs too long a suite, use git push --no-verify AFTER you have run the relevant tests and the build yourself.
- Never force-push to a branch with an open PR; only additive commits and merges.
- Pending decisions (<ids>): adopt the spec's RECOMMENDATION (already ratified by the user when they ordered the implementation) and record it where the plan asks.
- When done, post a progress comment on card <pbi> in <tracker>: <literal tracker command>
- CI: <triggers for this base | does not trigger: run locally <literal CI command> and attach the output in notes>
Reference documents (read in this order): plan (your tasks), spec, discovery, consistency.
```

Stage prompt (one agent per PR, in strict order, each receiving the result of the previous stage):

```plain text
You implement stage "<key>" of PBI <pbi> (<title>), tasks <tasks> of the plan.
<RULES>

Step 0: gh pr list --state all --search "<task paths>" created:>=<date of the previous search>. A new overlapping PR by another author: stop, return done=false with the PR in notes (it becomes a humanQuestion).

STAGE: branch <branch>, which must stay based on <base> (chain of stacked PRs, mirror of <precedent>).
[if new branch] NEW branch: cd <worktree> && git fetch origin && git checkout -b <branch> origin/<base> (if origin/<base> does not exist yet, use the local branch <base> created by the previous stage).
[if existing branch with an open PR] git checkout <branch> && git reset --hard origin/<branch>, then merge the new base (resolve conflicts following the plan's pitfalls). After implementing and pushing, change the PR base: gh pr edit <num> --base <base>.

Execute the tasks EXACTLY as written (the plan has numbered steps, snippets and literal commands; read the whole section before starting). Minimum validation before the push: <build> green and the tasks' tests + the touched module's suite green.
[if new branch] After the push, create the PR: gh pr create --base <base> --head <branch> --title "<title>" --body with summary, tasks covered, build/test evidence, reference to the card <tracker ref>.
[if first stage] Also run the baseline: install + build + green suite on the release branch before starting.
[otherwise] Previous stage completed: <JSON with branch, prUrl and notes of the previous stage>
Return the structured output; in notes include the commit hashes, any decision taken and, if CI did not trigger, the output of the CI command run locally (ciRan=false).
```

Expected structured output: `{ done, branch, prUrl, buildPass, testsPass, ciRan, deviations[], notes }`. The orchestrator interrupts the chain if `done` does not come back true.

**Wave executor variant** (a part with a wave of two or more tasks, see `waves.md`). It replaces the RULES lines about worktree, commit, push and PR with the text below. The script injects the worktree and Files into the prompt; `templates.wave` carries only the text below, and replaces the whole RULES.

```plain text
Wave executor: work only in the worktree and only in the Files received. A test in your Files that fails by a compile error in a file outside it: run it once more; if it persists, return done=false with the file in notes, without editing. Run only the tests of your Files, by path, with the test-by-path command received. Forbidden: git add, commit, stash, checkout, switch, restore, reset, clean, merge, rebase, pull, push; a dependency installer; a suite without a path, a project-wide type check, build, framework build/watch commands, code generators, lint or formatter outside your files, --watch, snapshot update, server, stub or docker. A test failure outside your Files is not yours: record it in notes. Return filesTouched from your own edits, never from git status. Ambiguity goes in question, without editing anything.
```

Structured output of the wave executor: `{ taskId, done, filesTouched[], testsRun, testsPass, deviations[], question, notes }`. The integrator of the part commits, runs build and the full suite, pushes and opens the PR. `workflow-chain.js` itself injects the prompts of the chain decider, the review lenses, the refuter and the verifier's acceptance matrix; `templates.v` and `templates.r` carry only the verifier script below and the architect's.

Do not cut: "execute EXACTLY as written" plus the `deviations` field (deviation allowed, but declared), the minimum validation before the push, the baseline in the first stage and the chain cutoff on failure.

### Chain verifier

```plain text
Final verification of PBI <pbi> in <repo>. Worktree: <worktree>. Reported results: <JSON with key, branch, prUrl, failed of each stage>
<RULES>

1. git fetch origin. For each link of the chain <branch 1> <- ... <- <branch N>: confirm that the remote branch contains the previous one (git rev-list --count in the right direction).
2. At the TIP of the chain, run npm ci, <build> and <FULL suite>. Report real numbers. If there are failures, FIRST check whether they are pre-existing on the <release branch> (same test failing there); a new failure introduced by the chain is reported with the culprit branch. [Only a small mechanical, declared correction may be committed additively on the culprit branch, same commit rules; a logic change you report and send back.]
3. gh pr list and confirm the chain of PR bases (each PR based on the previous branch, the first on the <release branch>). If CI does not trigger on stacked PRs, open a temporary draft PR of the tip against <base supported by CI> (or workflow_dispatch), wait for the real check and close the temporary PR.
4. Update the card: <tracker command with real status, full list of PRs in merge order, build and test results, decisions adopted>. Also confirm the remaining effort.
Return JSON: {chainOk, buildPass, testsSummary, ciRan, prs: [{num, url, base, head}], cardUpdated, problems: []}.
```

Do not cut: "report real numbers", the triage "first check whether the failure is pre-existing on the release" and the real CI at the tip. That is what separates verification with evidence from a declarative "all green".
