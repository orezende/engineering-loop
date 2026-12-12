export const meta = {
  name: 'engineering-loop-spec',
  description: 'Discovery, critiqued and refuted spec, and per-PBI consistency up to the human gate H1',
  phases: [
    { title: 'Discovery' },
    { title: 'Contracts' },
    { title: 'Spec' },
    { title: 'Consistency' },
  ],
}

const FULL = args.regime === 'full'
const DECIDER = 'opus'
const EXECUTOR = 'sonnet'
const CRITIC = 'opus'

const PREAMBLE = `${args.preamble}
Repos are READ-ONLY: ${args.repos.join(', ')}. Write only in ${args.outDir}.
Every claim carries repo@sha7:file:line and a confidence level (VERIFIED, READ, INFERRED, ASSUMED), or [CONFIRM].
A negative result is recorded with the command and scope. Judgment gap: stop and return the question, do not improvise.`

const LIST = { type: 'array', items: { type: 'object' } }
const obj = (props, required) => ({ type: 'object', properties: props, required })

const PLAN = obj({ file: { type: 'string' }, questions: LIST, premises: LIST, matrixEmptyCells: { type: 'number' } }, ['file', 'questions', 'matrixEmptyCells'])
const DISCOVERY = obj({ file: { type: 'string' }, refs: LIST, questions: LIST, findings: LIST, premises: LIST, contracts: LIST, dependencies: LIST, blastRadius: LIST, inFlight: LIST, humanQuestions: LIST, risks: LIST, estimate: { type: 'string' }, emptyBecause: { type: 'string' } }, ['file', 'questions', 'findings', 'contracts', 'humanQuestions', 'estimate'])
const AUDIT = obj({ invalidated: LIST, corrected: LIST, newQuestions: LIST, confidenceChanges: LIST }, ['invalidated', 'corrected', 'newQuestions'])
const AC = obj({ id: { type: 'string' }, text: { type: 'string' }, howToProve: { type: 'string' }, needsEnvironment: { type: 'boolean' } }, ['id', 'text', 'howToProve', 'needsEnvironment'])
const SPEC_V1 = obj({ file: { type: 'string' }, resolved: LIST, decisions: LIST, legacyDeviations: LIST, designCard: { type: 'string' }, delivery: { type: 'string' }, libBumps: LIST, remainingRisks: LIST, contractPoints: LIST, pendingConfirm: { type: 'number' }, acceptance: { type: 'array', items: AC } }, ['file', 'decisions', 'contractPoints', 'pendingConfirm'])
const SPEC = obj(SPEC_V1.properties, [...SPEC_V1.required, 'acceptance'])
const DEFECT = obj({ id: { type: 'string' }, excerpt: { type: 'string' }, defect: { type: 'string' }, evidence: { type: 'string' }, blocking: { type: 'boolean' } }, ['id', 'excerpt', 'defect', 'evidence', 'blocking'])
const REFUTATION = obj({ defects: { type: 'array', items: DEFECT }, emptyBecause: { type: 'string' } }, ['defects'])
const K = obj({ items: LIST }, ['items'])
const C = obj({ file: { type: 'string' }, divergences: LIST, deployOrder: LIST }, ['file', 'divergences', 'deployOrder'])

async function runChecked(prompt, opts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await agent(prompt, opts)
    if (r) return r
    log(`${opts.label}: null output, rerunning`)
  }
  throw new Error(`${opts.label}: blocked after 2 attempts`)
}

const dir = (pbi) => `${args.outDir}/${pbi.id}-${pbi.slug}`

phase('Discovery')
const discoveries = await pipeline(args.pbis,
  (_, pbi) => runChecked(`${PREAMBLE}\nPhase D1, discovery plan for PBI ${pbi.id}.\n${args.templates.d1}\nCard: ${pbi.card}\nSave to ${dir(pbi)}/01-discovery-plan.md`,
    { label: `D1 ${pbi.id}`, phase: 'Discovery', schema: PLAN, model: DECIDER, effort: 'high' }),
  (plan, pbi) => runChecked(`${PREAMBLE}\nPhase D2, run the discovery for PBI ${pbi.id} following ${plan.file}.\n${args.templates.d2}\nSave to ${dir(pbi)}/02-discovery.md`,
    { label: `D2 ${pbi.id}`, phase: 'Discovery', schema: DISCOVERY, model: EXECUTOR, effort: 'high' }),
  async (disc, pbi) => {
    if (!disc.findings.length && !disc.emptyBecause) throw new Error(`D2 ${pbi.id}: empty discovery without justification`)
    const audit = await runChecked(`${PREAMBLE}\nPhase D3, skeptic. Check the citations in ${disc.file} and refute whatever does not hold up.\n${args.templates.d3}\nLedger: ${JSON.stringify(disc)}`,
      { label: `D3 ${pbi.id}`, phase: 'Discovery', schema: AUDIT, model: CRITIC, effort: 'high' })
    return { pbi, disc, audit }
  },
)

const ready = discoveries.filter(Boolean)
log(`Discovery finished for ${ready.length}/${args.pbis.length} PBIs`)

let itemsK = { items: [] }
if (ready.length > 1) {
  phase('Contracts')
  itemsK = await runChecked(`${PREAMBLE}\nPhase K, pre-spec contracts between PBIs.\n${args.templates.k}\n${JSON.stringify(ready.map((p) => ({ pbi: p.pbi.id, contracts: p.disc.contracts, dependencies: p.disc.dependencies, inFlight: p.disc.inFlight })))}`,
    { label: 'K', phase: 'Contracts', schema: K, model: DECIDER, effort: 'high' })
}

const ACCEPTANCE = 'Return in acceptance every acceptance criterion of the spec: id, text, howToProve (the test that proves it, or the literal proof script for the environment: what to trigger, what to query and the expected result) and needsEnvironment (true when an automated test is not enough). A criterion without an executable howToProve is a spec defect.'

phase('Spec')
const specs = await pipeline(ready,
  (p) => runChecked(`${PREAMBLE}\nPhase S1, spec v1 for PBI ${p.pbi.id}.\n${args.templates.s1}\nAudited ledger: ${JSON.stringify({ disc: p.disc, audit: p.audit })}\nK items: ${JSON.stringify(itemsK.items.filter((i) => i.pbi === p.pbi.id))}\nSave to ${dir(p.pbi)}/03-spec.md`,
    { label: `S1 ${p.pbi.id}`, phase: 'Spec', schema: SPEC_V1, model: DECIDER, effort: 'high' }),
  (v1, p) => runChecked(`${PREAMBLE}\nPhase S2. You did NOT write this spec. Mandate: destroy and rewrite ${v1.file}, with defect-driven discovery.\n${args.templates.s2}\nRemaining risks: ${JSON.stringify(v1.remainingRisks)}\n${ACCEPTANCE}`,
    { label: `S2 ${p.pbi.id}`, phase: 'Spec', schema: SPEC, model: CRITIC, effort: 'xhigh' }),
  async (s2, p) => {
    const refutation = await agent(`${PREAMBLE}\nPhase S3, refuter of the final spec ${s2.file} for PBI ${p.pbi.id}. You neither wrote nor critiqued this spec, and you do not rewrite it. The critic itself rewrote it, so this text has never been read by an adversary: it is the text that goes to human ratification.\nLook, opening the code at the pinned ref and the discovery ${p.disc.file}, for: a spec claim that the code contradicts; a contract with a field, type or name different from the real one; a decision D-n supported by a finding invalidated by the audit (${JSON.stringify(p.audit.invalidated)}); an acceptance criterion that cannot be proven as written; a blast-radius edge case with no defined behavior; a contradiction between sections.\nEach defect has a literal excerpt of the spec, anchored evidence (repo@sha7:file:line or the section it contradicts) and blocking (true when implementing as written produces an error or rework). A defect without an anchor does not count. No defects: emptyBecause with what you checked.`,
      { label: `S3 ${p.pbi.id}`, phase: 'Spec', schema: REFUTATION, model: DECIDER, effort: FULL ? 'xhigh' : 'high' })
    const unrefuted = !refutation || (!refutation.defects.length && !refutation.emptyBecause)
    if (unrefuted) log(`S3 ${p.pbi.id}: no valid refutation, the spec goes to H1 marked as unrefuted`)
    const defects = refutation ? refutation.defects : []
    const blockers = defects.filter((d) => d.blocking)
    let final = s2
    let fixedWithoutRecritique = []
    if (FULL && blockers.length) {
      final = await runChecked(`${PREAMBLE}\nPhase S2b, directed correction of spec ${s2.file} for PBI ${p.pbi.id}. Fix ONLY these defects, each fix anchored in evidence; the rest of the spec stays as is. A defect that depends on a human decision or on the environment becomes a Pending decisions item with a recommendation. Record it in the footer changelog.\n${JSON.stringify(blockers)}\n${ACCEPTANCE}`,
        { label: `S2b ${p.pbi.id}`, phase: 'Spec', schema: SPEC, model: CRITIC, effort: 'high' })
      fixedWithoutRecritique = blockers.map((d) => d.id)
    }
    if (final.pendingConfirm > 0) log(`${p.pbi.id}: ${final.pendingConfirm} remaining [CONFIRM] become a pending decision at H1`)
    return {
      pbi: p.pbi,
      spec: final,
      humanQuestions: p.disc.humanQuestions,
      unrefuted,
      fixedWithoutRecritique,
      openDefects: defects.filter((d) => !fixedWithoutRecritique.includes(d.id)),
      ledger: { invalidatedInAudit: p.audit.invalidated.length, newQuestionsFromAudit: p.audit.newQuestions.length, refutationDefects: defects.length, blocking: blockers.length },
    }
  },
)

const finals = specs.filter(Boolean)
let consistency = null
if (FULL && finals.length) {
  phase('Consistency')
  consistency = await runChecked(`${PREAMBLE}\nPhase C, cross the contract points and fix the specs directly in the files.\n${args.templates.c}\n${JSON.stringify(finals.map((f) => ({ pbi: f.pbi.id, file: f.spec.file, contractPoints: f.spec.contractPoints, delivery: f.spec.delivery })))}\nSave to ${args.outDir}/00-consistency.md`,
    { label: 'C', phase: 'Consistency', schema: C, model: DECIDER, effort: 'xhigh' })
}

return {
  gate: 'H1',
  blocked: args.pbis.map((p) => p.id).filter((id) => !finals.some((f) => f.pbi.id === id)),
  specs: finals.map((f) => ({
    pbi: f.pbi.id,
    file: f.spec.file,
    designCard: f.spec.designCard,
    pending: f.spec.pendingConfirm,
    humanQuestions: f.humanQuestions,
    acceptance: f.spec.acceptance,
    unrefuted: f.unrefuted,
    openDefects: f.openDefects,
    fixedWithoutRecritique: f.fixedWithoutRecritique,
    ledger: f.ledger,
  })),
  consistency,
}
