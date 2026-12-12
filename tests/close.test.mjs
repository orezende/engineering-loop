import test from 'node:test'
import assert from 'node:assert/strict'
import { run, byLabel } from './harness.mjs'

const SCRIPT = 'workflow-close.js'
const acs = [{ id: 'AC1', text: 'a', howToProve: 'send order', needsEnvironment: true }, { id: 'AC2', text: 'b', howToProve: 'query', needsEnvironment: true }, { id: 'AC3', text: 'c', howToProve: 'log', needsEnvironment: true }]
const argsProof = (regime) => ({ stage: 'proof', regime, preamble: 'PRE', outDir: '/o', units: [{ pbi: '100', spec: 's', dir: '/o/100', environment: 'dev: ssh, read-only and test order', deploy: { ref: 'abc1234', at: '2026-11-25T10:00' }, acs }] })
const proofs = [
  { ac: 'AC1', proven: true, evidence: 'order 991 status 90', observedAt: '2026-11-25T10:20', command: 'select ...' },
  { ac: 'AC2', proven: true, evidence: 'doc 5100', observedAt: '2026-11-25T10:21', command: 'select ...' },
  { ac: 'AC3', proven: true, evidence: '', observedAt: '', command: '' },
]

test('proof: only counts a criterion with complete evidence confirmed by the checker', async () => {
  const { output, calls, errors } = await run(SCRIPT, argsProof('full'), (label) => label.startsWith('proof') ? { file: '/o/100/05-proof.md', proofs } : { ac: label.split(' ').pop(), confirms: label.endsWith('AC1'), observed: 'doc 5100 does not exist' })
  assert.deepEqual(errors, [])
  assert.equal(byLabel(calls, 'check').length, 2)
  assert.match(byLabel(calls, 'proof')[0].prompt, /Never QAS or PRD/)
  assert.deepEqual(output.units[0].proven, ['AC1'])
  assert.deepEqual(output.units[0].notProven.map((n) => n.ac), ['AC2', 'AC3'])
  assert.match(output.units[0].notProven[0].reason, /checker did not confirm/)
  assert.deepEqual(output.delivered, [])
})

test('light proof: no checker, a criterion missing from the report stays unproven', async () => {
  const { output, calls } = await run(SCRIPT, argsProof('light'), () => ({ file: 'f', proofs: proofs.slice(0, 2) }))
  assert.equal(byLabel(calls, 'check').length, 0)
  assert.deepEqual(output.units[0].proven, ['AC1', 'AC2'])
  assert.deepEqual(output.units[0].notProven, [{ ac: 'AC3', reason: 'criterion missing from the report' }])
})

const ledger = (extra = {}) => ({ waves: 2, redWindows: 0, invalidated: [], findings: 0, refuted: 0, reviewRounds: 1, lensesWithoutOutput: [], ...extra })
const argsRetro = (round, regime = 'full') => ({ stage: 'retro', regime, preamble: 'PRE', outDir: '/o', skillDir: '/skill', templates: ['/kb/t1.md'], round })
const clean = { chain: { repos: [{ repo: 'org/api', pbi: '100', approved: true, tests: 'ok', unproven: [], amendments: [], ledger: ledger() }], failed: [] } }

test('retro with no event spends no agent', async () => {
  const { output, calls } = await run(SCRIPT, argsRetro(clean), () => { throw new Error('should not have been called') })
  assert.equal(calls.length, 0)
  assert.deepEqual(output.lessons, [])
})

test('retro: events come from the ledger and a lesson knocked down by the adversary does not come back as a patch', async () => {
  const round = {
    humanCorrections: [{ gate: 'H1', text: 'owner changed the deploy order' }],
    chain: {
      repos: [{ repo: 'org/api', pbi: '100', approved: true, tests: 'ok', unproven: ['AC2'], amendments: [{ part: 'P1', stop: 'red wave', reason: 'forgotten consumer', anchor: 'x', tasks: ['B2'] }], ledger: ledger({ findings: 3, refuted: 1, invalidated: [{ part: 'P1', id: 'B', reason: 'outside-files' }] }) }],
      failed: [{ unit: 'org/val 101', reason: 'escalated to the human (contract)', amendments: [], ledger: ledger() }],
    },
    proof: { units: [{ pbi: '100', notProven: [{ ac: 'AC3', reason: 'no access' }] }] },
  }
  const lesson = (id) => ({ id, events: ['EV-1'], phaseThatShouldCatch: 'Q', cause: 'c', patch: { file: '/skill/waves.md', from: 'a', to: 'b' } })
  const { output, calls, errors } = await run(SCRIPT, argsRetro(round), (label) => label === 'retro' ? { file: '/o/06-retro.md', lessons: [lesson('L1'), lesson('L2')], noLesson: ['EV-7'] } : { keeps: label.endsWith('L1'), reason: 'equivalent rule already exists in waves.md:23' })
  assert.deepEqual(errors, [])
  assert.deepEqual(output.events.map((e) => e.type), ['human-correction', 'decider-amendment', 'task-invalidated-outside-files', 'unit-stopped', 'criterion-without-test', 'review-finding-the-plan-did-not-prevent', 'criterion-not-proven-in-environment'])
  assert.equal(byLabel(calls, 'judge').length, 2)
  assert.equal(byLabel(calls, 'judge')[0].model, 'opus')
  assert.equal(byLabel(calls, 'retro')[0].model, 'opus')
  assert.deepEqual(output.lessons.map((l) => l.id), ['L1'])
  assert.deepEqual(output.discarded, [{ id: 'L2', reason: 'equivalent rule already exists in waves.md:23' }])
  assert.match(byLabel(calls, 'retro')[0].prompt, /you propose, you do not edit the skill or templates/)
})
