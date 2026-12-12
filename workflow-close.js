export const meta = {
  name: 'engineering-loop-close',
  description: 'Proof of the acceptance criteria in the environment after deploy (stage proof) or round retro with critiqued lessons (stage retro)',
  phases: [
    { title: 'Proof' },
    { title: 'Check' },
    { title: 'Retro' },
  ],
}

const requireFields = (target, fields, where) => fields.forEach((f) => { if (target[f] === undefined || target[f] === '') throw new Error(`${where}: missing ${f}`) })
requireFields(args, ['stage', 'regime', 'preamble', 'outDir'], 'args')

const FULL = args.regime === 'full'
const DECIDER = 'opus'
const EXECUTOR = 'sonnet'
const CRITIC = 'opus'

const STRS = { type: 'array', items: { type: 'string' } }
const obj = (props, required) => ({ type: 'object', properties: props, required })

async function runChecked(prompt, opts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await agent(prompt, opts)
    if (r) return r
    log(`${opts.label}: null output, rerunning`)
  }
  throw new Error(`${opts.label}: blocked after 2 attempts`)
}

if (args.stage === 'proof') {
  requireFields(args, ['units'], 'args')
  args.units.forEach((u, i) => {
    requireFields(u, ['pbi', 'spec', 'dir', 'environment', 'deploy', 'acs'], `args.units[${i}]`)
    requireFields(u.deploy, ['ref', 'at'], `args.units[${i}].deploy`)
  })
  const proofSchema = (u) => {
    const ID = { type: 'string', enum: u.acs.map((a) => a.id) }
    return obj({ file: { type: 'string' }, proofs: { type: 'array', items: obj({ ac: ID, proven: { type: 'boolean' }, evidence: { type: 'string' }, observedAt: { type: 'string' }, command: { type: 'string' }, reason: { type: 'string' } }, ['ac', 'proven']) } }, ['file', 'proofs'])
  }
  const CHECK = obj({ ac: { type: 'string' }, confirms: { type: 'boolean' }, observed: { type: 'string' } }, ['ac', 'confirms', 'observed'])
  const BOUNDS = `${args.preamble}\nOnly the environment described below, and only what the description authorizes. Never QAS or PRD. Write only in ${args.outDir}.`
  const isValid = (p) => p.proven && p.evidence && p.observedAt && p.command

  phase('Proof')
  const outputs = await pipeline(args.units,
    (_, u) => runChecked(`${BOUNDS}\nIn-environment proof for PBI ${u.pbi}, after the deploy of ${u.deploy.ref} at ${u.deploy.at}.\nEnvironment (how to access it and what is allowed): ${u.environment}\nSpec: ${u.spec}\nAcceptance criteria to prove: ${JSON.stringify(u.acs)}\nFor each criterion, run the howToProve script in the environment and record what YOU observe now: the literal command or query, the result, a verifiable identifier (record id, document number, log line with timestamp) and the moment of observation, which must be after the deploy. Automated tests, code reading and evidence from before the deploy do not prove anything. If you could not access it or the result diverges: proven=false with the literal reason, without working around it. Save the record to ${u.dir}/05-proof.md. Every criterion appears exactly once.`,
      { label: `proof ${u.pbi}`, phase: 'Proof', schema: proofSchema(u), model: EXECUTOR, effort: 'high' }),
    async (res, u) => {
      const claimed = res.proofs.filter(isValid)
      const checked = FULL
        ? await parallel(claimed.map((p) => () => agent(`${BOUNDS}\nChecker of the proof of criterion ${p.ac} of PBI ${u.pbi}. Environment: ${u.environment}\nClaimed: ${JSON.stringify(p)}\nRe-run ONLY the read query and confirm that the identifier exists, has the claimed result and is later than ${u.deploy.at}. Do not generate new data or trigger processing. If you did not find it or it diverges: confirms=false with what you saw.`,
          { label: `check ${u.pbi} ${p.ac}`, phase: 'Check', schema: CHECK, model: EXECUTOR, effort: 'medium' })))
        : claimed.map((p) => ({ ac: p.ac, confirms: true, observed: 'no checker in the light regime' }))
      const proven = claimed.filter((p, i) => checked[i] && checked[i].confirms).map((p) => p.ac)
      return {
        pbi: u.pbi,
        file: res.file,
        proven,
        notProven: u.acs.filter((a) => !proven.includes(a.id)).map((a) => {
          const p = res.proofs.find((x) => x.ac === a.id)
          const i = claimed.indexOf(p)
          const reason = !p ? 'criterion missing from the report' : !isValid(p) ? p.reason || 'no evidence, command or observation time' : checked[i] ? `checker did not confirm: ${checked[i].observed}` : 'checker without output'
          return { ac: a.id, reason }
        }),
      }
    },
  )
  const done = outputs.filter(Boolean)
  return {
    gate: 'delivery only with notProven empty; an unproven criterion goes back to the decider or to the environment owner',
    units: done,
    delivered: done.filter((x) => !x.notProven.length).map((x) => x.pbi),
    noOutput: args.units.filter((_, i) => !outputs[i]).map((u) => u.pbi),
  }
}

requireFields(args, ['round', 'skillDir', 'templates'], 'args')
const spec = args.round.spec || { specs: [], blocked: [] }
const chain = args.round.chain || { repos: [], failed: [] }
const proof = args.round.proof || { units: [] }
const units = [...chain.repos, ...chain.failed]

const events = [
  ...(args.round.humanCorrections || []).map((c) => ({ type: 'human-correction', phase: c.gate, detail: c.text })),
  ...spec.blocked.map((id) => ({ type: 'pbi-blocked-in-spec', phase: 'spec', detail: id })),
  ...spec.specs.filter((s) => s.unrefuted).map((s) => ({ type: 'spec-unrefuted', phase: 'S3', detail: s.pbi })),
  ...spec.specs.flatMap((s) => (s.openDefects || []).filter((d) => d.blocking).map((d) => ({ type: 'blocking-defect-that-reached-H1', phase: 'S2', detail: `${s.pbi}: ${d.defect}` }))),
  ...spec.specs.filter((s) => s.fixedWithoutRecritique.length).map((s) => ({ type: 'blocking-defect-that-passed-critique', phase: 'S2', detail: `${s.pbi}: ${s.fixedWithoutRecritique.join(', ')}` })),
  ...units.flatMap((x) => x.amendments.map((e) => ({ type: 'decider-amendment', phase: 'P or Q', detail: `${x.repo || x.unit} ${e.part}: ${e.stop} -> ${e.reason}` }))),
  ...units.flatMap((x) => x.ledger.invalidated.map((i) => ({ type: `task-invalidated-${i.reason}`, phase: 'I', detail: `${x.repo || x.unit} ${i.part} ${i.id}` }))),
  ...units.flatMap((x) => x.ledger.lensesWithoutOutput.map((l) => ({ type: 'lens-without-output', phase: 'R', detail: `${x.repo || x.unit} ${l}` }))),
  ...chain.failed.map((x) => ({ type: 'unit-stopped', phase: 'chain', detail: `${x.unit}: ${x.reason}` })),
  ...chain.repos.filter((x) => !x.approved).map((x) => ({ type: 'review-rejected', phase: 'V', detail: `${x.repo} ${x.pbi}: ${x.tests}` })),
  ...chain.repos.filter((x) => x.unproven.length).map((x) => ({ type: 'criterion-without-test', phase: 'P', detail: `${x.repo} ${x.pbi}: ${x.unproven.join(', ')}` })),
  ...chain.repos.filter((x) => x.ledger.findings > x.ledger.refuted).map((x) => ({ type: 'review-finding-the-plan-did-not-prevent', phase: 'P or Q', detail: `${x.repo} ${x.pbi}: ${x.ledger.findings - x.ledger.refuted} finding(s) survived refutation` })),
  ...proof.units.flatMap((x) => x.notProven.map((n) => ({ type: 'criterion-not-proven-in-environment', phase: 'proof', detail: `${x.pbi} ${n.ac}: ${n.reason}` }))),
].map((e, i) => ({ id: `EV-${i + 1}`, ...e }))

if (!events.length) return { gate: 'nothing to learn from this round', events, lessons: [], discarded: [] }

const PATCH = obj({ file: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } }, ['file', 'from', 'to'])
const LESSON = obj({ id: { type: 'string' }, events: STRS, phaseThatShouldCatch: { type: 'string' }, cause: { type: 'string' }, patch: PATCH }, ['id', 'events', 'phaseThatShouldCatch', 'cause', 'patch'])
const RETRO = obj({ file: { type: 'string' }, lessons: { type: 'array', items: LESSON }, noLesson: STRS }, ['file', 'lessons', 'noLesson'])
const JUDGMENT = obj({ keeps: { type: 'boolean' }, reason: { type: 'string' } }, ['keeps', 'reason'])
const TARGETS = `Files a patch may target: the skill's files in ${args.skillDir} (SKILL.md, phases.md, waves.md, workflow-spec.js, workflow-chain.js, workflow-close.js) and the templates ${args.templates.join(', ')}.`

phase('Retro')
const retro = await runChecked(`${args.preamble}\nRetro of the engineering-loop round. Write only in ${args.outDir}: you propose, you do not edit the skill or templates.\nEvents of this round (stops, amendments, invalidations, findings, unproven criteria, human corrections): ${JSON.stringify(events)}\n${TARGETS} Read the target excerpt before proposing.\nFor each event or group of events with the same cause: the phase that should have caught it, the cause in that phase's instruction (what the prompt or the script let through) and a literal patch: file, current excerpt (from, copied from the file) and new excerpt (to). The patch is a general, short rule, without narrating the case. A rule that already exists and was not followed gets no new text: the patch is mechanical (a check in the script, a required field in the schema). An event that is bad luck, environment or a legitimate human decision goes in noLesson with the id and the reason. A lesson without an event from this round does not enter.\nSave to ${args.outDir}/06-retro.md.`,
  { label: 'retro', phase: 'Retro', schema: RETRO, model: DECIDER, effort: 'high' })

const judgments = FULL
  ? await parallel(retro.lessons.map((l) => () => agent(`${args.preamble}\nAdversary of lesson ${l.id} of the engineering-loop retro. Read only.\nLesson: ${JSON.stringify(l)}\nEvents it cites: ${JSON.stringify(events.filter((e) => l.events.includes(e.id)))}\n${TARGETS}\nkeeps=false if any of these holds: the patch would not have prevented the cited event; an equivalent rule already exists in the target file (grep and cite the line); the from excerpt does not exist in the file; the patch narrates a case instead of giving a rule; the patch contradicts another rule of the skill. Otherwise keeps=true.`,
    { label: `judge ${l.id}`, phase: 'Retro', schema: JUDGMENT, model: CRITIC, effort: 'high' })))
  : retro.lessons.map(() => ({ keeps: true, reason: 'no adversary in the light regime' }))

return {
  gate: 'patch to the skill or a template only with the user\'s ok; an accepted lesson becomes a gotcha entry in your knowledge base',
  file: retro.file,
  events,
  lessons: retro.lessons.filter((_, i) => judgments[i] && judgments[i].keeps),
  discarded: retro.lessons.map((l, i) => ({ id: l.id, reason: judgments[i] ? judgments[i].reason : 'adversary without output' })).filter((_, i) => !(judgments[i] && judgments[i].keeps)),
  noLesson: retro.noLesson,
}
