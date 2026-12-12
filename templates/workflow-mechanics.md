# Workflow mechanics

Reference for writing, adapting or debugging the loop's workflow scripts (discovery and spec, plan and chain, close). The coordinator reads it together with the templates it embeds in `args.templates`. The workflows are JS scripts that orchestrate subagents through the primitives `agent()`, `pipeline()`, `parallel()`, `phase()` and `log()`. Each `agent()` receives a full prompt, a `label`, a `phase`, optionally an output `schema` for structured output, an `effort` level and a `model`. The snippets below are the reference design; the shipped scripts (`workflow-spec.js`, `workflow-chain.js`, `workflow-close.js`) implement the same topology with simpler schemas, so treat field lists here as the full set an agent should return and the scripts' schemas as the subset they enforce.

## 1. Topology

Per-PBI stages (discovery plan, discovery, skeptic) run as a `pipeline`: each PBI advances through its own chain of agents, and the result of one stage is the first argument of the next. Consistency is a deliberate barrier, because it crosses contracts between PBIs (the envelope one PBI sends versus what another receives, the response of one sufficient for another's adapter, the statuses one persists versus what the others produce). After it, the plans are parallel again, and the final QA is a single agent with edit power that creates the `README.md` index.

The work is split into two workflows separated by the human gate H1, so that the plan (the phase that is most expensive in lines) is not written on a design the repo owner has not accepted. Every phase with structured output goes through `runChecked` (section 6), and the corrections from D3 and K go back into the JSON before the spec.

Model routing: decision and adversarial critique are Opus (the critique in an agent separate from the author), execution is Sonnet.

```javascript
// workflow 1: D0 -> H1
phase('Dossier')
await parallel(REPOS_LIST.filter(r => !cached(r)).map(r => () =>
  agent(dossierPrompt(r), { label: `d0-${r.name}`, phase: 'Dossier', model: 'sonnet', effort: 'high' })))

const discs = await pipeline(PBIS,
  (p) => runChecked(() => agent(planPrompt(p), { phase: 'Discovery Plan', model: 'opus', schema: PLAN_SCHEMA }), p, 'D1'),
  (plan, p) => plan && runChecked(() => agent(discPrompt(p, plan), { phase: 'Discovery', model: 'sonnet', effort: 'high', schema: DISCOVERY_SCHEMA }), p, 'D2'),
  async (disc, p) => {
    if (!disc) return null
    const audit = await runChecked(() => agent(auditPrompt(p, disc, REGIME), { phase: 'Audit', model: 'opus', schema: AUDIT_SCHEMA }), p, 'D3')
    return audit && escalateCritical(applyAudit(disc, audit))
  }
)
const discOf = (p) => discs[PBIS.indexOf(p)]

phase('Contracts')
const k = PBIS.length > 1 && REGIME !== 'light'
  ? await runChecked(() => agent(contractCheckpointPrompt(discs.filter(Boolean)), { model: 'opus', schema: K_SCHEMA }), { id: 'all' }, 'K')
  : { items: [], emptyBecause: 'single PBI or light regime' }
if (!k) { log('K blocked, specs do not run'); return blockedReport(discs) }
const ready = (p) => discOf(p) && mergeK(discOf(p), p, k)

const specs = await pipeline(PBIS.filter(discOf),
  (p) => runChecked(() => agent(specV1Prompt(p, ready(p)), { phase: 'Spec', model: 'opus', schema: SPEC_SCHEMA }), p, 'S1'),
  (v1, p) => v1 && runChecked(() => agent(criticPrompt(p, v1, ready(p)), { phase: 'Spec', model: 'opus', effort: 'high', schema: SPEC_SCHEMA }), p, 'S2')
)

if (specs.length < PBIS.length || specs.some(s => !s)) { log('PBI blocked, consistency does not run'); return blockedReport(specs) }
phase('Consistency')
if (REGIME !== 'light') await agent(consistencyPrompt(specs), { model: 'opus', effort: 'high' })
// end of workflow 1: H1 (cards, pending decisions, in-flight search redone, estimate vs card)

// workflow 2 (after H1)
const plans = await parallel(PBIS.map(p => () =>
  runChecked(() => agent(implPlanPrompt(p), { phase: 'Plan', model: 'opus', effort: 'high', schema: IMPL_PLAN_SCHEMA }), p, 'P')))
const over = plans.filter((pl, i) => pl && overBudget(pl, discOf(PBIS[i])))
if (over.length) { log('plan over budget, back to H1'); return blockedReport(over) }
await agent(qaPrompt(), { phase: 'QA', model: 'opus', effort: 'high' })
```

- **D1 with schema.** A plan that failed does not feed D2 silently.
- **D2 publishes right away.** The D2 agent itself writes the `humanQuestions` in its PBI's section of `00-human-pending.md`, so the user answers in parallel while D3 and K run. The Workflow script has no disk access: reading the answers is done by S1, which reads that section before writing.
- **D3 returns a patch, not prose.** The Audit markdown is only a record; what counts is the AUDIT applied by `applyAudit`. An invalidated finding does not reach the spec as fact.
- **K goes back to the PBI.** `mergeK` adds each item to the ledger of the affected PBI (Q or humanQuestion), and S2 requires a resolution or a pending decision for each.
- **Light regime.** `REGIME = 'light'` changes the D3 prompt (spot-check of 5 citations, without the extra questions); K and C do not run.

## 2. Schemas

Loose strings become items with an ID, which allows mechanical auditing of question -> finding -> decision. The markdown carries the full content; the JSON carries the actionable summary injected into the next prompt. Field-by-field detail is in `discovery-protocol.md`.

```javascript
const CONF = { type: 'string', enum: ['VERIFIED', 'READ', 'INFERRED', 'ASSUMED'] }
const SOURCE = { type: 'string', enum: ['code', 'test', 'config-env', 'data', 'runtime-log', 'deployed-version', 'pr-review', 'board', 'meeting', 'kb', 'human'] }
const Q_STATUS = { type: 'string', enum: ['answered', 'negative', 'open-code', 'open-human', 'open-environment'] }

const PLAN_SCHEMA = {
  type: 'object',
  required: ['file', 'questions', 'premises', 'matrixEmptyCells'],
  properties: {
    file: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', required: ['id', 'critical', 'source'] } },
    premises: { type: 'array', items: { type: 'object', required: ['id', 'text', 'refutedBy'] } },
    matrixEmptyCells: { type: 'integer', maximum: 0 },
  },
}

const DISCOVERY_SCHEMA = {
  type: 'object',
  required: ['file', 'refs', 'questions', 'findings', 'premises', 'contracts', 'dependencies', 'blastRadius', 'environmentVariants', 'inFlight', 'humanQuestions', 'risks', 'estimate'],
  properties: {
    file: { type: 'string' },
    refs: { type: 'array', items: { type: 'object', required: ['repo', 'ref', 'sha', 'fetchedAt'] } },
    questions: { type: 'array', items: { type: 'object', required: ['id', 'critical', 'source', 'status', 'findings'], properties: {
      id: { type: 'string' }, text: { type: 'string' }, critical: { type: 'boolean' }, source: SOURCE, status: Q_STATUS,
      findings: { type: 'array', items: { type: 'string' } } } } },
    findings: { type: 'array', items: { type: 'object', required: ['id', 'q', 'claim', 'evidence', 'source', 'confidence'], properties: {
      id: { type: 'string' }, q: { type: 'string' }, claim: { type: 'string' },
      evidence: { type: 'string' }, source: SOURCE, confidence: CONF, testRef: { type: 'string' },
      negative: { type: 'object', required: ['query', 'scope', 'refs', 'variants'] },
      alternatives: { type: 'array', items: { type: 'string' } } } } },
    premises: { type: 'array', items: { type: 'object', required: ['id', 'text', 'status', 'findings'], properties: {
      status: { type: 'string', enum: ['confirmed', 'refuted', 'open'] } } } },
    contracts: { type: 'array', items: { type: 'object', required: ['name', 'producer', 'consumers', 'shapeRef', 'consumerSearch'] } },
    dependencies: { type: 'array', items: { type: 'object', required: ['name', 'kind', 'evidence', 'state'], properties: {
      kind: { type: 'string', enum: ['import', 'runtime-call', 'env-config', 'deploy', 'board'] },
      state: { type: 'string', enum: ['exists-in-target', 'in-pr', 'board-only', 'missing'] } } } },
    blastRadius: { type: 'array', items: { type: 'object', required: ['symbol', 'callers', 'operations', 'tested'] } },
    environmentVariants: { type: 'array', items: { type: 'object', required: ['variant', 'branchRef', 'extraEffect', 'sample'] } },
    inFlight: { type: 'array', items: { type: 'object', required: ['pr', 'author', 'state', 'overlap', 'createdAt'] } },
    humanQuestions: { type: 'array', items: { type: 'object', required: ['id', 'question', 'owner', 'blocking', 'recommendation'], properties: { q: { type: 'string' } } } },
    risks: { type: 'array', items: { type: 'object', required: ['id', 'prob', 'impact', 'mitigation'] } },
    estimate: { type: 'object', required: ['size', 'hoursMin', 'hoursMax', 'cardHours', 'units', 'uncertainty', 'why'], properties: {
      cardHours: { type: ['number', 'string'] },
      units: { type: 'array', items: { type: 'object', required: ['unit', 'hours', 'evidence'] } } } },
    emptyBecause: { type: 'string' },
  },
}

const AUDIT_SCHEMA = {
  type: 'object',
  required: ['invalidated', 'corrected', 'newQuestions', 'confidenceChanges'],
  properties: {
    invalidated: { type: 'array', items: { type: 'string' } },
    corrected: { type: 'array', items: { type: 'object', required: ['id', 'field', 'from', 'to'] } },
    newQuestions: { type: 'array', items: { type: 'object', required: ['id', 'text', 'critical', 'source', 'status', 'findings'] } },
    confidenceChanges: { type: 'array', items: { type: 'object', required: ['id', 'from', 'to'] } },
    emptyBecause: { type: 'string' },
  },
}

const K_SCHEMA = {
  type: 'object',
  required: ['items'],
  properties: {
    items: { type: 'array', items: { type: 'object', required: ['pbi', 'kind', 'text', 'becomes'], properties: {
      kind: { type: 'string', enum: ['contract', 'external-consumer', 'in-flight', 'circular'] },
      becomes: { type: 'string', enum: ['Q', 'humanQuestion'] } } } },
    emptyBecause: { type: 'string' },
  },
}

const SPEC_SCHEMA = {
  type: 'object',
  required: ['file', 'resolved', 'decisions', 'legacyDeviations', 'designCard', 'delivery', 'libBumps', 'remainingRisks', 'contractPoints'],
  properties: {
    file: { type: 'string' },
    resolved: { type: 'array', items: { type: 'object', required: ['q', 'how', 'findings'] } },
    decisions: { type: 'array', items: { type: 'object', required: ['id', 'text', 'findings', 'isShape', 'ownerAccepted', 'ownerPrecedent'] } },
    legacyDeviations: { type: 'array', items: { type: 'object', required: ['item', 'legacyAnchor', 'new', 'proof'] } },
    designCard: { type: 'string' },
    delivery: { type: 'object', required: ['deployOrder', 'coexistence', 'rollback', 'rollbackPrecedent', 'provesInProd'] },
    libBumps: { type: 'array', items: { type: 'object', required: ['lib', 'from', 'to', 'published', 'peersOk'] } },
    remainingRisks: { type: 'array', items: { type: 'string' } },
    contractPoints: { type: 'array', items: { type: 'string' } },
  },
}

const IMPL_PLAN_SCHEMA = {
  type: 'object',
  required: ['file', 'parts', 'hours'],
  properties: { file: { type: 'string' }, parts: { type: 'array', items: { type: 'object' } }, hours: { type: 'number' } },
}

const RESULT_SCHEMA = {
  type: 'object',
  required: ['done', 'branch', 'prUrl', 'buildPass', 'testsPass', 'ciRan', 'notes'],
  properties: {
    done: { type: 'boolean' }, branch: { type: 'string' }, prUrl: { type: 'string' }, buildPass: { type: 'boolean' }, testsPass: { type: 'boolean' },
    ciRan: { type: 'boolean' },
    deviations: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
}
```

`done` is the chain's gate, `prUrl`, `branch` and `notes` are the handoff, `buildPass`, `testsPass` and `ciRan` are evidence (`ciRan` false requires the output of the CI command run locally in `notes`), and `deviations` records declared deviations. `contractPoints` remains the field that gives Consistency its objective cross-check agenda. Compatibility: `openQuestions` = `questions` whose status is neither `answered` nor `negative`; text `findings` = `claim` + `evidence`.

### Functions that close the ledger

```javascript
const RANK = ['VERIFIED', 'READ', 'INFERRED', 'ASSUMED']
const weakest = (cs) => cs.length ? RANK[Math.max(...cs.map(c => RANK.indexOf(c)))] : 'ASSUMED'

const withConfidence = (disc) => ({ ...disc, questions: disc.questions.map(q => {
  const alive = q.findings.filter(id => disc.findings.some(f => f.id === id))
  return { ...q, findings: alive, confidence: weakest(alive.map(id => disc.findings.find(f => f.id === id).confidence)) }
}) })

const patch = (item, audit) => ({ ...item,
  ...Object.fromEntries(audit.corrected.filter(c => c.id === item.id).map(c => [c.field, c.to])),
  ...(audit.confidenceChanges.some(c => c.id === item.id) ? { confidence: audit.confidenceChanges.find(c => c.id === item.id).to } : {}) })

const applyAudit = (disc, audit) => withConfidence({ ...disc,
  findings: disc.findings.filter(f => !audit.invalidated.includes(f.id)).map(f => patch(f, audit)),
  questions: [...disc.questions.map(q => patch(q, audit)), ...audit.newQuestions] })

const escalateCritical = (disc) => {
  const open = disc.questions.filter(q => q.critical && ['INFERRED', 'ASSUMED'].includes(q.confidence) && !disc.humanQuestions.some(h => h.q === q.id))
  open.forEach(q => log(`Critical Q ${q.id} without strong evidence: becomes a blocking human decision`))
  return { ...disc, humanQuestions: [...disc.humanQuestions, ...open.map(q => ({ id: `H-${q.id}`, q: q.id, question: q.text ?? q.id, owner: 'owner', blocking: true, recommendation: 'directed round in S2 or the owner decides' }))] }
}

const mergeK = (disc, p, k) => {
  const mine = k.items.filter(i => i.pbi === p.id)
  return { ...disc,
    questions: [...disc.questions, ...mine.filter(i => i.becomes === 'Q').map((i, n) => ({ id: `Q-K${n + 1}`, text: i.text, critical: true, source: 'code', status: 'open-code', findings: [], confidence: 'ASSUMED' }))],
    humanQuestions: [...disc.humanQuestions, ...mine.filter(i => i.becomes === 'humanQuestion').map((i, n) => ({ id: `H-K${n + 1}`, question: i.text, owner: 'user', blocking: true, recommendation: 'coordinate with the PR author or the owner' }))],
    contractItems: mine }
}

const overBudget = (plan, disc) => {
  const card = Number(disc?.estimate?.cardHours)
  return plan.hours > 1.5 * (disc?.estimate?.hoursMax ?? 0) || (card > 0 && plan.hours > 2 * card)
}
```

The discovery's stop rule becomes a mechanical check: after `applyAudit`, no critical Q with INFERRED or ASSUMED confidence is left without a matching humanQuestion. K's items enter after that check on purpose: they are S2's work, which must resolve them or move them to pending decisions.

## 3. Shared context: `common()` and `RULES`

Every per-PBI prompt of the main workflow receives the same preamble, built by a function:

```javascript
const common = (p) => `PBI ${p.id} - ${p.focus}
Work item context (read first): ${CTX}
${REPOS}
Output directory (the only place you may write): ${OUT}
Convention: English, no em dashes (use comma, colon or hyphen), clean markdown.`
```

It injects in each agent: the PBI's focus (the long scope sentence defined in the `PBIS` array), the work item context file, the `REPOS` block with the repos and the precedent, the output directory and the writing conventions. It also carries the paths of the D0 dossiers and the relevant lessons from your knowledge base (if any).

In the implementation scripts the analogous role is played by the `RULES` block: non-negotiable rules (worktree, that is, a parallel isolated checkout of the same git repository; commit format; zero comments; TDD, the test written before the code; when to use `--no-verify`; already ratified decisions; the command that updates the card in your tracker; reference documents in reading order).

## 4. Effort levels and model per phase

The `effort` parameter is chosen per phase according to how much investigation or judgment it demands:
- `effort: 'high'` on heavy phases: `discovery` (answering everything by really reading code), the final spec (adversarial critique with directed discovery), `consistency`, `plan` (junior-executable plans), `final QA`, and all agents of the implementation workflows (each PR stage and each final verification). Also the D0 dossier.
- No explicit `effort` (default) on lighter or preparatory phases: the discovery plan and spec v1, which is deliberately a draft to be destroyed and rewritten by the adversarial critique right after. Also the D3 skeptic (short scope) and the K checkpoint.

The implicit criterion: spend high effort where there is extensive code reading, correction with edit power or real execution (build, tests, PRs), and default effort where the output is an intermediate draft that another phase will harden.

Model: decision is Opus (discovery plan, spec v1, consistency, implementation plan, QA, architecture, plan amendments, retro); adversarial critique is Opus in a separate agent from the author (D3 skeptic, S2 critique, S3 refutation, review lenses, retro adversary); execution is Sonnet (D0 and D2 evidence gathering, implementation per PR, verification, proof). Rules that apply here: whatever the script does not declare follows the session's model; an environment-level subagent model override takes precedence over the script; prompt caching only matches between agents with the same model, effort, tools, schema and directory, so vary the model between phases, never inside a fan-out; a Sonnet stage that meets an unexpected judgment call stops and escalates, it does not improvise.

## 5. Read-only repos, output in a single place

The `REPOS` block opens with an explicit rule:

```javascript
Local repos (READ-ONLY - never modify anything inside them; some have a dirty working tree):
```

And `common()` closes the perimeter from the other side: `Output directory (the only place you may write): ${OUT}`. In the methodology phases (discovery, spec, plan) the agents read the real repos, including remote branches and PRs, but all artifacts go to a dedicated directory. In the implementation workflows the same concern appears as worktree isolation: "Working worktree: `${WT}` ... NEVER touch the main checkout `<main checkout>`", and when several worktrees coexist the rule also lists the other worktrees that must not be touched.

## 6. Failure propagation

In the implementation workflows the chain of stacked PRs runs in a sequential `for`, and the failure of a stage interrupts the following ones, because each branch is the base of the next:

```javascript
if (!r || !r.done) {
  log(`Stage ${pr.key} FAILED, interrupting the chain (the next ones depend on it).`)
  results.push({ key: pr.key, branch: pr.branch, failed: true, detail: r })
  break
}
results.push({ key: pr.key, branch: pr.branch, ...r })
```

The gate covers two failure modes: an agent that returned nothing (`!r`) and an agent that returned but declared `done: false`. A deliberate variation exists when the last stage is in another repo and has no dependents: its failure does not interrupt anything. In every case the `failed: true` record with the raw `detail` goes to the `results` array, which is serialized into the Verification phase prompt, so the final verification knows exactly what failed.

### Rule: failure is not silence

A `?? []` fallback or a `filter(Boolean)` lets a discovery that failed reach the spec as "no open questions and no risks", indistinguishable from a perfect discovery. So:

```javascript
const isValid = (out) => Boolean(out) && !(out.matrixEmptyCells > 0) &&
  (Object.values(out).some(v => Array.isArray(v) && v.length > 0) || Boolean(out.emptyBecause))

const runChecked = async (run, p, stage) => {
  for (const attempt of [1, 2]) {
    const out = await run()
    if (isValid(out)) return out
    log(`${stage} of PBI ${p.id}: invalid output on attempt ${attempt}`)
  }
  log(`${stage} of PBI ${p.id} blocked`)
  return null
}
```

- It applies to D1, D2, D3, K, S1, S2 and P. A null or malformed output reruns the phase once; on the second failure the PBI is marked as blocked in `README.md`.
- An empty list only counts with `emptyBecause` filled in.
- Consistency does not run with a spec missing, and the specs do not run with K blocked: the workflow stops and reports which PBIs blocked.

## 7. How one phase feeds the next

The central pattern: the markdown document carries the full content, and the structured JSON carries the actionable summary that is injected literally into the next prompt via `JSON.stringify`.

- Discovery -> Spec v1: after `applyAudit`, `escalateCritical` and `mergeK`: the unanswered `questions` with confidence, the refuted `premises`, the `risks`, `dependencies`, `blastRadius`, `environmentVariants`, the `humanQuestions` and the PBI's `contractItems`. Human answers already given are read by S1 in `00-human-pending.md`.
- Spec v1 -> Adversarial critique: `Pending markers reported: ${JSON.stringify(spec?.remainingRisks ?? [])}`. The critic also receives the full ledger of Q, the premises, the matrix and the `contractItems`, so that the author's bias does not choose the target alone.
- Discoveries -> K: `contracts[]`, `dependencies[]` and `inFlight[]` of all PBIs, with the `fetchedAt` of each, to redo the in-flight PR search.
- Final specs -> Consistency: `Contract points reported by each: ${JSON.stringify(specs.map(...))}` and the `delivery` of each spec.
- Consistency -> Plan: via file (`also read ${OUT}/00-consistency.md`), not via JSON.
- In the implementations, stage N -> stage N+1: `Previous stage completed: ${JSON.stringify({ branch: prev.branch, prUrl: prev.prUrl, notes: (prev.notes || '').slice(0, 400) })}` (the `slice` bounds the handoff size), and all stages -> Verification: `Reported results: ${JSON.stringify(results.map(r => ({ key: r.key, branch: r.branch, prUrl: r.prUrl, failed: r.failed || false })))}`. Each stage also receives the date of the previous in-flight PR search, for step 0.
- Accesses use optional chaining with a fallback (`disc?.openQuestions ?? []`), so a stage with malformed output degrades to an empty list instead of breaking the script. That is only safe because the output went through `runChecked` first.
