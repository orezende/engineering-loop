import test from 'node:test'
import assert from 'node:assert/strict'
import { run, byLabel } from './harness.mjs'

const SCRIPT = 'workflow-spec.js'
const args = (regime, n = 1) => ({ regime, preamble: 'PRE', outDir: '/o', repos: ['/c/api'], templates: { d1: 'D1', d2: 'D2', d3: 'D3', k: 'K', s1: 'S1', s2: 'S2', c: 'C' }, pbis: Array.from({ length: n }, (_, i) => ({ id: `10${i}`, slug: 's', card: 'card' })) })
const acceptance = [{ id: 'AC1', text: 't', howToProve: 'test x', needsEnvironment: false }]
const spec = (extra = {}) => ({ file: '/o/100-s/03-spec.md', decisions: [], contractPoints: [], pendingConfirm: 0, remainingRisks: [], designCard: 'c', delivery: 'd', acceptance, ...extra })
const defect = (id, blocking) => ({ id, excerpt: 't', defect: `defect ${id}`, evidence: 'api@abc1234:a.ts:1', blocking })

function base(overrides = {}) {
  return (label) => {
    for (const [prefix, fn] of Object.entries(overrides)) if (label.startsWith(prefix)) return fn(label)
    if (label.startsWith('D1')) return { file: 'p', questions: [], matrixEmptyCells: 0 }
    if (label.startsWith('D2')) return { file: '/o/100-s/02-discovery.md', questions: [], findings: [{ id: 'F1' }], contracts: [], humanQuestions: [], estimate: '8h' }
    if (label.startsWith('D3')) return { invalidated: [{ id: 'F9' }], corrected: [], newQuestions: [] }
    if (label === 'K') return { items: [] }
    if (label.startsWith('S3')) return { defects: [], emptyBecause: 'checked contracts and ACs' }
    if (label.startsWith('S')) return spec()
    if (label === 'C') return { file: 'c', divergences: [], deployOrder: [] }
    throw new Error(`no response for ${label}`)
  }
}

test('full: blocking defect from the refutation goes to directed correction and the non-blocking one reaches H1 open', async () => {
  const { output, calls, errors } = await run(SCRIPT, args('full'), base({ S3: () => ({ defects: [defect('X1', true), defect('X2', false)] }) }))
  assert.deepEqual(errors, [])
  const s3 = byLabel(calls, 'S3')[0]
  assert.equal(s3.model, 'opus')
  assert.equal(byLabel(calls, 'C')[0].model, 'opus')
  assert.ok(calls.every((c) => ['opus', 'sonnet'].includes(c.model)))
  assert.match(s3.prompt, /"id":"F9"/)
  const s2b = byLabel(calls, 'S2b')
  assert.equal(s2b.length, 1)
  assert.match(s2b[0].prompt, /defect X1/)
  assert.doesNotMatch(s2b[0].prompt, /defect X2/)
  assert.deepEqual(output.specs[0].fixedWithoutRecritique, ['X1'])
  assert.deepEqual(output.specs[0].openDefects.map((d) => d.id), ['X2'])
  assert.deepEqual(output.specs[0].acceptance, acceptance)
  assert.equal(output.specs[0].ledger.blocking, 1)
})

test('light: refutation only lists, with no correction or consistency', async () => {
  const { output, calls } = await run(SCRIPT, args('light'), base({ S3: () => ({ defects: [defect('X1', true)] }) }))
  assert.equal(byLabel(calls, 'S2b').length, 0)
  assert.equal(byLabel(calls, 'S3')[0].model, 'opus')
  assert.deepEqual(output.specs[0].openDefects.map((d) => d.id), ['X1'])
  assert.equal(output.consistency, null)
})

test('dead or empty refuter without justification marks the spec as unrefuted, without blocking', async () => {
  const dead = await run(SCRIPT, args('full'), base({ S3: () => null }))
  assert.equal(dead.output.specs[0].unrefuted, true)
  assert.deepEqual(dead.output.blocked, [])
  const empty = await run(SCRIPT, args('full'), base({ S3: () => ({ defects: [] }) }))
  assert.equal(empty.output.specs[0].unrefuted, true)
  const justified = await run(SCRIPT, args('full'), base())
  assert.equal(justified.output.specs[0].unrefuted, false)
})

test('empty discovery without justification blocks the PBI', async () => {
  const { output } = await run(SCRIPT, args('full'), base({ D2: () => ({ file: 'd', questions: [], findings: [], contracts: [], humanQuestions: [], estimate: '' }) }))
  assert.deepEqual(output.blocked, ['100'])
})
