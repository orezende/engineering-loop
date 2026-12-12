# Templates: discovery, spec and consistency

Full prompts for phases D0 to C of the engineering loop (dossier, discovery plan, discovery, skeptic, contracts checkpoint, spec v1, adversarial critique, cross-PBI consistency). The coordinator reads this file and embeds each template in `args.templates` (`d1`, `d2`, `d3`, `k`, `s1`, `s2`, `c`) of the spec workflow.

Placeholders are written as `<...>`. Each template states the phase goal, what it delivers and what must not be cut. The schemas and ledger functions are in `workflow-mechanics.md`, and the discovery rules behind these prompts are in `discovery-protocol.md`.

## Shared block (injected in every phase)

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

Do not cut "READ-ONLY" on the repos or "the only place you may write": together they bound the agent's reach and prevent accidental edits in dirty checkouts.

Do not cut the key precedent: it anchors every phase to a pattern already approved, and without it each agent invents its own shape. The precedent only enters after it is validated (`gh pr view --json state,mergedBy,reviews`, and `git log --oneline origin/<base> -- <paths>` looking for later `fix:` and `refactor:` commits), and the counterexamples carry the review objections.

## D0. Repository dossier (one per repo, cached by sha)

Goal: cheap, reusable context, so that N planners and N executors do not re-explore the same repo from scratch. Reuse the dossier if the sha of the target ref has not changed.

```plain text
You will write the DOSSIER of repository <repo> at ref <ref> (sha <sha7>, after git fetch).
<shared block without PBI>

Write <epic>/00-dossier/<repo>@<sha7>.md with:
1. Stack and effective versions: runtime, framework, and for each internal library (your org's scoped packages) the version RESOLVED in the lockfile, not the one in package.json nor the library's default branch, plus each library's peerDependencies.
2. Request tree: entry points (HTTP, queue, cron, manual reprocess, admin endpoint, trigger) down to the handlers, with an anchor per hop. E.g. in SAP CAP: srv/*.cds, before/on/after handlers, db/*.cds, test/.
3. Repo rules: read AGENTS.md, ai/rules/* and ai/context/* IN FULL (or the equivalent files of your repo) and extract a NEVER/ALWAYS list, one line per rule, with the anchor. List what was not read and why.
4. Delivery mechanics: the five literal commands the chain will use (install dependencies, build, type check, full suite, test by path; "none" when the repo lacks the step), CI triggers (base branches in the CI workflow files) and the literal command of each job, pre-push hooks and known pre-existing failures, test runner and collection glob, whether the runner type-checks (if not, require tsc --noEmit or the equivalent), the owner's merge style (rebase or merge), where infrastructure is declared (IaC, manifests, seeds reapplied on deploy), envs read per environment in the manifests, and how the owner has done rollback or switch-off before (cite the PR).
5. Glossary of business rules confirmed by tests (test file:line) and debts: rules found in the code without a test.
6. Owner and direction: owner = CODEOWNERS of the path; without CODEOWNERS, the author of the most merges in git log --merges -n 100 origin/<base> -- <path>. Record who it is and how you got there. List the owner's last 15 merged PRs, one line each, and the pattern they signal. Read gh pr view <n> --comments for those PRs and for CLOSED PRs on the topic; a recurring review objection becomes a NEVER/ALWAYS line anchored in the comment.
Return the file path and a 5-line summary.
```

Do not cut: the full reading of the repo's AI/context files, the NEVER/ALWAYS list and the operational definition of the owner. In practice, the rules that block an architect's review are the ones written in those files and in past PR reviews, not in the code, so a discovery that declares them "not read" is incomplete.

## D1. Discovery plan (one per PBI)

Goal: turn the card into a concrete investigation agenda, with questions answerable by verifiable evidence. Inputs: work item context, repos, dossiers, precedent, live context. Output: `01-discovery-plan.md` plus PLAN. Quality criterion: only cite paths the agent verified exist (hard rule: explore the repos BEFORE writing).

```plain text
You will build a technical DISCOVERY PLAN for PBI <pbi> of <initiative>.
<shared block>

Step 0, live context (record the result at the top of the plan):
- git fetch in each repo; note ref, sha and fetch date.
- gh pr list --state all --search "<target paths> <domain terms>" by ANY author in the last 30 days, in all touched repos, with creation date. An open or merged PR in the same scope is "in flight": if there is overlap, record it as a critical Q.
- Comments and attachments of the card, and cited sibling cards.

Write <epic>/<pbi>-<slug>/01-discovery-plan.md with:
- PBI goal in one sentence and acceptance criteria (from the context). Classify each AC as "provable by code" or "needs environment"; an AC that needs environment and is irreversible has the access (tenant, certificate, token, kubectl, database) listed as a prerequisite with an owner.
- Card critique: ambiguous ACs, ACs that contradict the code, missing ACs (observability, rollback, existing data), files cited in the card that do not exist (git ls-tree), hours estimated in the card (or "absent").
- Dependencies: table name | kind (import, runtime-call, env-config, deploy, board) | evidence | state (exists-in-target, in-pr, board-only, missing). Every dependency cited on the board gets a state verified by gh pr list and git ls-remote of the cited card.
- Premises (P-n) the plan assumes, each with the question that would refute it.
- Questions the discovery MUST answer (Q-n, numbered, specific, each with a source: code, test, config-env, data, runtime-log, deployed-version, pr-review, board, kb or human). Mark critical = external contract, regulated or financial data, irreversible, legacy switch-off or design shape. E.g. "what is the current HTTP route of <operation> in <repo> and what is the exact shape of the response?". Not "understand the flow of X".
- Mandatory coverage per axis: contracts, data, errors and retry, idempotency and reprocessing, observability, deploy and rollback, security and permissions, configuration per environment/tenant/region and seeds.
- Delivery block: (1) where the new infrastructure is declared and who applies it; (2) deploy order and version coexistence; (3) does existing data need migration or backfill?; (4) how to switch off or roll back, following the repo pattern recorded in the dossier (a new toggle, flag or env is a shape decision and needs the owner's acceptance); (5) which log or metric proves in production that it worked.
- Coverage matrix: rows = ACs, columns = happy, error, retry/idempotency, edge, legacy to preserve, delivery. Each cell with a Q-n or "N/A: reason".
- Investigation map: per repo, which directories/files/branches/PRs to look at and what to extract from each (cite real paths you already verified exist with Glob/ls; do not invent paths). Start from the dossier and only ask what it does not answer.
- What to learn from precedent <precedent> (which PRs/files mirror each part of this PBI) and from the fixes made after it.
- Known risks and pitfalls to confirm.
- What is NOT answerable by evidence (source human), kept separate, already phrased as a question for the owner.
Before writing, spend time exploring the repos so that the map points to real files. Return the structured output (PLAN), with matrixEmptyCells counted in the matrix you wrote.
```

Do not cut: "cite real paths you already verified exist; do not invent paths" and "spend time exploring before writing", which keep the plan from being born hallucinated. Also keep the matrix: without it the plan defines the universe on its own, and phase D2 only answers what was asked.

A good question names the two things to compare and the objective rule (for example, "how does the legacy build the Id, and what length does the schema require?"), so that the answer is a diff, not a guess. The plan should also separate what is not answerable from code (route path decision, sync flow versus saga) so that it becomes the pending-decisions section of the spec. The dependency table by kind catches blockers declared on the board that are not real, and real blockers (deploy, env) that the board does not mention.

## D2. Executed discovery (one per PBI)

Goal: answer ALL the plan's questions with real evidence. Output: `02-discovery.md` plus DISCOVERY. When working trees are dirty, read through `git show origin/<branch>:<path>`, and each answer cites `repo@sha7:path:line`.

```plain text
Execute the discovery plan <epic>/<pbi>-<slug>/01-discovery-plan.md (read it first) for PBI <pbi>.
<shared block>

0. Audit the plan before answering: an empty matrix cell without a justified N/A becomes a new question (Q-extra-n). A premise without a refutation question gets one.
1. Answer ALL questions by really reading the code, at the pinned ref. Each claim carries evidence repo@sha7:path:line (or excerpt, branch/PR) and a confidence level: VERIFIED (runtime, data or a test that was executed), READ (code followed end to end), INFERRED (partial reading, a name, an absence), ASSUMED (= [CONFIRM]). A rule confirmed by a test cites the test.
2. Where the plan points to something that does not exist, record it as a finding, with the command, repos+refs searched, variations tried (camelCase, snake_case, topic prefix, partial string, dynamically built name) and where else it could be (IaC, published library, config in a database). Without this, the absence is at most INFERRED.
3. For a cited internal library, read it at the version resolved in the consuming service's lock (git show v<x>:<path> in the library), not on the default branch.
4. For each legacy flow touched: 1 to 3 real input and output samples (log, log table, bucket) saved as golden fixtures, or "inaccessible: reason"; and, for a data-dependent rule, the query that measures the affected universe (count, distribution per tenant/region).
5. For ambiguous behavior or a critical Q with an INFERRED answer, record at least one alternative hypothesis and the evidence that rules it out.
6. Blast radius: for each symbol, config or override the PBI will change, run find-references or a reverse grep at the pinned ref and list symbol | callers@sha | affected operations | covered by test?. Shared code (communicator, builder, HTTP client, config) almost always serves other operations.
7. Variants per tenant, region and environment: grep at the pinned ref for branches on tenant, region, environment or production flags and for per-provider endpoint tables. List variant | branch@sha | extra effect, and for each variant with its own branch a real sample or "inaccessible: reason". Record them in environmentVariants[].
8. Dependencies: complete the plan's table with verified state. Every env read by the new code is checked in the manifests of each environment; absent in some environment becomes a Delivery block item. A board-only dependency becomes a humanQuestion.
9. Investigation beyond the plan: each deviation becomes Q-extra-n with source, critical and reason, at most 5 per PBI (<examples: contracts under development in another repo, real shape of the legacy response, layout/schema, how the precedent solved the equivalent problem>). Beyond 5, it becomes a scope humanQuestion.

Write <epic>/<pbi>-<slug>/02-discovery.md with:
- Refs header: repo: ref @ sha (fetch date).
- Premises confirmed or REFUTED, highlighted at the top.
- Answers per question (Q-n -> F-n), with evidence and confidence.
- Map of the current (legacy) flow and of the target flow.
- End-to-end chain of the target operation: caller, route, validator, builder, communicator, external operation, parser, return to the caller; anchor and ref at each hop. Every status-code comparison with the type (string or number) and the possible non-numeric values.
- Blast radius and variants (steps 6 and 7).
- Inventory of entries and effects: entry | handler@sha | effects (DB, bucket, event, external call, audit log), including reprocessing, cron and admin.
- Legacy parity: lists of statuses, validations and fixed fields of the legacy, with anchor.
- Inventory of relevant contracts and types with real shapes and, for each contract, producer, consumers and the consumer search across the whole org (gh search code), not only the cloned repos.
- Dependency table with state (step 8).
- In flight and direction: overlapping PRs (with creation date) and the pattern of the owner's recent PRs.
- Ledger of unknowns: table Q-n | critical | status (answered, negative, open-code, open-human, open-environment) | F-n | confidence.
- Gaps and open questions (Q with status open-*) with what is missing to close them.
- Self-questioning, as a table question | answer | evidence | re-read done (file@sha), covering (a) hidden dependency (queue, env, side effect), (b) error and failure scenario, (c) whether the inference matches the test; at least 1 re-read per critical Q.
- Estimate by units: file or handler to change, new contract, characterization test, planned PR, each unit with hours and evidence; size S, M or L, hoursMin and hoursMax from the sum, the card's cardHours (or "absent"), uncertainty and why listing the units.
Append your humanQuestions to the PBI's section in <epic>/00-human-pending.md, so the user can answer in parallel. Return the structured output (DISCOVERY). An empty list only with emptyBecause.
```

Do not cut: "each answer with evidence" and "where the plan points to something that does not exist, record that as a finding too". Zero claims without evidence, and the record of the negative, are what make the discovery trustworthy. Also keep the blast radius and the variants: they are the two failure classes that the end-to-end chain of the target operation does not see (shared code that serves other operations, and per-tenant or per-region branches). A good discovery also challenges the plan's own premises when the code contradicts them, for example when two flows were merged into one.

## D3. Discovery skeptic (one per PBI)

Goal: audit the discovery before the spec inherits a wrong finding as fact. The output that counts is the AUDIT, which the script applies to the D2 JSON.

```plain text
You are the discovery skeptic for PBI <pbi>. Read <epic>/<pbi>-<slug>/01-discovery-plan.md and 02-discovery.md.
<shared block>
Reported ledger: <questions, premises and findings from D2>

1. Re-verify max(5, 20%) of the citations that support expected D-n or a critical Q (open repo@sha:path:line and check that it says what the claim alleges). A false citation invalidates the finding and forces a review of its neighbors.
2. Try to refute the 5 most loaded findings (the ones that will support the most decisions), starting with the INFERRED ones.
3. Audit the coverage matrix, the premises, the blast radius and the dependencies: a cell, premise or shared symbol without an answer becomes a Q.
4. List 3 questions that should have been asked and were not, and answer them.
Write an "Audit" addendum in 02-discovery.md as a record. Return the structured output AUDIT: invalidated (F-n), corrected ({id, field, from, to}), newQuestions (complete Q, with text, critical, source, status and findings), confidenceChanges ({id, from, to}). With no corrections, fill emptyBecause.
```

Light regime: only step 1 with 5 citations, plus the AUDIT.

## K. Pre-spec contracts checkpoint (light barrier, only with more than 1 PBI)

```plain text
You cross the contracts of the discoveries of <initiative> BEFORE the specs.
Contracts, dependencies and in-flight PRs per PBI: <contracts[], dependencies[], inFlight[] and refs[].fetchedAt of all PBIs>
<repos and context of the shared block>

0. Redo gh pr list --state all --search "<target paths>" created:>=<previous fetch date> in each repo. A new overlapping PR enters as an in-flight item.
Point out: (a) the same contract described with a different name, shape or semantics across PBIs; (b) a consumer or producer outside the epic that the change may break; (c) an in-flight PR by another author that overlaps scope; (d) a circular transport dependency (a topic, route or library that no PBI delivers). Write section 0 of <epic>/00-consistency.md and append the humanQuestion items to <epic>/00-human-pending.md.
Return the structured output K: items [{pbi, kind (contract, external-consumer, in-flight, circular), text, becomes (Q for the affected PBI to resolve in S2, humanQuestion if it is coordination)}]. With no items, emptyBecause.
```

Calibration: this checkpoint catches, before three whole specs are written, a saga that depends on topics no PBI delivers and parallel PRs by other authors on the same paths. That is why the in-flight search is redone in K, in H1 and in step 0 of each chain stage.

## S1. Spec v1

Goal: a complete first version, deliberately a draft that the critique will harden. Honesty rule: a claim without an anchor gets `[CONFIRM: ...]`; field names come from the discovery, never invented.

```plain text
Write SPEC v1 for PBI <pbi>. Read first: <epic>/<pbi>-<slug>/01-discovery-plan.md, <epic>/<pbi>-<slug>/02-discovery.md (with the Audit) and the PBI's section in <epic>/00-human-pending.md (human answers already given count as decisions).
<shared block>
Open questions from the discovery (already audited): <unanswered questions, with confidence>
Refuted premises: <premises with status refuted>
Risks: <risks from the previous phase>
Dependencies, blast radius and variants: <dependencies, blastRadius, environmentVariants>
Contracts checkpoint items for this PBI: <K items>

Write <epic>/<pbi>-<slug>/03-spec.md as a complete engineering spec:
- Context and goal; explicit scope and non-scope
- Behavior specified case by case (<domain cases: success, duplicate, error, retry, edges>), with EXACT contracts: request/response/event/envelope shapes with real field names taken from the discovery, never invented
- Compatibility: what cannot change (response to the client, API contract, other operations in the blast radius) and how that will be guaranteed
- Table "Legacy deviations": item | legacy (anchor) | new | proof. Parity is the default; a deviation without production proof or the owner's acceptance is [CONFIRM]
- Design decisions D-n with justification and the F-n that support them, aligned with the target repo's AGENTS.md, the dossier's NEVER/ALWAYS list and precedent <precedent>. Critical behavior does not rest only on INFERRED F.
- Delivery: deploy order, version coexistence, rollback in the repo's pattern (with the rollback precedent from the dossier), what proves it in production
- Verifiable acceptance criteria, mapped 1:1 to those of the work item
- Section "Open questions" with what still depends on confirmation
Mark with [CONFIRM: ...] any claim you could not anchor in discovery evidence. Return the structured output.
```

Do not cut: the `[CONFIRM: ...]` marker and the rule "real field names, never invented". The marker turns uncertainty into a traceable item that the critique will hunt.

## S2. Adversarial critique + directed discovery + final spec

Goal: a skeptical architect, different from the author, destroys and rewrites the spec. Output: the rewritten spec with a changelog in the footer, a "Discovery round 2" addendum in `02-discovery.md`, the design card and a detailed `contractPoints`. This is where the spec improves with each new finding: the critique generates questions, the questions generate discovery, the discovery rewrites the spec. The critique also works the other way: with evidence it can overturn a wrong requirement of v1. Decision and critique are Opus, and the critique runs in an agent separate from the author.

```plain text
You are a skeptical architect. Make spec <epic>/<pbi>-<slug>/03-spec.md of PBI <pbi> IMPECCABLE.
<shared block>
Pending markers reported: <remainingRisks from spec v1>
Complete discovery ledger (not only what the author chose to report): <questions, premises, findings with confidence, dependencies, blastRadius, environmentVariants>
Contracts checkpoint items for this PBI: <K items>

Mandatory process:
1. Read the spec, 02-discovery.md (with the Audit) and the plan. List ALL defects: claims without evidence, pending [CONFIRM], vague or invented contracts, missing edge cases (<domain examples: timeout, resource without handler, partial operation, idempotency/reprocessing, concurrency>), unverifiable acceptance criteria, conflicts with AGENTS.md, with the NEVER/ALWAYS list or with precedent <precedent>, legacy deviations without proof, decisions supported only by INFERRED F. A change in shared code without blastRadius is a defect; parity without checking the variants line by line is a defect; a contracts-checkpoint item without resolution is a defect.
2. For EACH defect, do directed discovery in the code to resolve it (read the files, branches and PRs). Only leave unanswered what genuinely depends on a human decision or the environment. At most 2 directed rounds; a critical Q still open becomes a blocking human decision.
3. Library version: if any decision requires a new version of an internal library, (a) npm view <lib> versions (or your registry's equivalent) and confirm that the version with the feature is published; (b) npm ls and the peerDependencies of all internal libraries co-installed in each consumer. Record in libBumps {lib, from, to, published, peersOk}; published or peersOk false becomes a pending decision.
4. Rewrite <epic>/<pbi>-<slug>/03-spec.md incorporating everything (overwrite, keeping a changelog in the footer with what changed from v1). Zero remaining [CONFIRM] except those that depend on a human/environment, and those must become the "Pending decisions" section with a recommendation. State in the header: "There is no remaining [CONFIRM]: what depends on a human decision or on the environment is in the pending decisions section, each item with a recommendation".
5. Write at the top of the spec the "Design card" (at most 10 lines): where it stitches in, transport, rollback, where the code lives, what it reuses, what stays out. Each line cites the owner's most similar PR and states "follows" or "diverges because". A divergence, or a new toggle, flag or env, is isShape with ownerAccepted=false and goes to Pending decisions.
6. Also update <epic>/<pbi>-<slug>/02-discovery.md with a "Discovery round 2" addendum containing the new evidence.
Return the structured output (delivery with deployOrder, coexistence, rollback, rollbackPrecedent and provesInProd; a very detailed contractPoints, which feeds the cross-PBI consistency check).
```

Do not cut: step 2 (discovery directed by each defect, not armchair critique) and the rule "zero remaining `[CONFIRM]` except human/environment, which become Pending decisions with a recommendation". Also keep the design card with the owner's PR cited per line.

Practical lessons the process encodes: a `[CONFIRM]` on a field the critique can verify in code should be resolved by the directed round (the spec would otherwise tell the implementer to read a field that does not exist); a peer-dependency mismatch between co-installed internal libraries only surfaces at a clean install unless step 3 catches it on paper; and a toggle by env is the natural answer to "how to roll back" yet may be an anti-pattern for the repo owner, which is why it needs acceptance.

## C. Cross-PBI consistency (barrier)

Goal: cross the finished specs and fix contract divergences between PBIs at the cheapest phase (paper). Output: specs corrected directly and `00-consistency.md` with an executive summary, delivery order and dependency map. It also records what was CONSISTENT without correction and consolidates the pending decisions of all specs in a single table with owner and recommendation, which the `README.md` reuses as status. In practice this pass finds several cross-service divergences per epic.

```plain text
You are the consistency guardian of <initiative>. There are <N> finished specs:
- <epic>/<pbi 1>-<slug>/03-spec.md
- <epic>/<pbi N>-<slug>/03-spec.md
Contract points reported by each: <contractPoints collected from the specs>
Delivery of each: <delivery collected from the specs>
Section 0 (pre-spec checkpoint): <epic>/00-consistency.md
<repos and context of the shared block>

Check and FIX (editing the specs directly) any divergence between them:
- Is the envelope/contract that <producer pbi> sends exactly what <consumer pbi> receives? Same field names, same topic/route, same semantics of <ambiguous fields>?
- Is the response that <provider pbi> returns enough for <adapter pbi> to rebuild the identical legacy response?
- Are the statuses/events that <validator pbi> expects to persist the ones the other PBIs produce, with the same names coming from the contract <external dependency under development>? Do status comparisons have the same type and handle non-numeric values?
- Does the delivery sequence (<pbi 1> -> <pbi N>) have no circular dependency or gap (something one PBI validates but nobody implements)? Compare the specs' deployOrder with each other: same order, version coexistence defined, and each PR compiles in isolation?
- Terminology and type names identical across the <N> specs.
- Was each item of section 0 resolved or is it in the pending decisions?
Each correction must be anchored in code evidence, not in preference. Record the decisions in <epic>/00-consistency.md (also create an executive summary of the set, with the delivery order and the dependency map between the PBIs, what was consistent without correction and the single table of pending decisions with owner and recommendation). Update <epic>/00-human-pending.md with the design cards and each PBI's estimate against the card. Return a summary of the divergences found and fixed.
```

Do not cut: "check and FIX by editing the specs directly" and "each correction anchored in code evidence, not in preference".
