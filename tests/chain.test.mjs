import test from 'node:test'
import assert from 'node:assert/strict'
import { run, pure, byLabel } from './harness.mjs'

const SCRIPT = 'workflow-chain.js'
const t = (id, files, dependsOn = ['none'], extra = {}) => ({ id, files, dependsOn, ...extra })
const commands = { install: 'pip install -e .', suite: 'pytest -q', testByPath: 'pytest <paths> -q' }
const unit = (parts, extra = {}) => ({ pbi: '100', repo: 'org/api', clone: '/c/api', base: 'main', plan: '/o/100/04-impl-plan.md', spec: '/o/100/03-spec.md', commands, parts, ...extra })
const argsChain = (units, regime = 'full') => ({ stage: 'chain', regime, preamble: 'PRE', outDir: '/o', wtRoot: '/wt', templates: { i: 'TI', wave: 'TW', v: 'TV', r: 'TR' }, units })
const argsPlan = { stage: 'plan', regime: 'full', preamble: 'PRE', outDir: '/o', templates: { p: 'TP', q: 'TQ' }, units: [{ pbi: '100', spec: 's', dir: '/o/100', estimateD2: 10 }] }

const idsOfWave = (prompt) => prompt.match(/Integrator of wave \[([^\]]*)\]/)[1].split(', ')
const executorTask = (label) => label.split(' ').pop()
const acceptance = [{ ac: 'AC1', test: 't::a', passed: true, proof: 'test' }, { ac: 'AC2', passed: true, proof: 'environment' }]

function base(overrides = {}) {
  return (label, prompt, opts) => {
    for (const [prefix, fn] of Object.entries(overrides)) if (label.startsWith(prefix)) return fn(label, prompt, opts)
    if (label.startsWith('prep')) return { wt: '/wt/org-api/100', sha: 'aaa0000', baselineGreen: true, tests: '10 passed' }
    if (label.startsWith('X ')) return { taskId: executorTask(label), done: true, filesTouched: [], testsPass: true }
    if (label.startsWith('integrate')) return { green: true, committed: idsOfWave(prompt), invalidated: [], head: 'bbb1111', tests: '12 passed' }
    if (label.startsWith('PR ')) return { done: true, branch: 'b', prUrl: `pr/${label}`, buildPass: true, testsPass: true, notes: '' }
    if (label.startsWith('I ')) return { done: true, branch: 'b', prUrl: `pr/${label}`, buildPass: true, testsPass: true, notes: '', doneTasks: [], head: 'ccc2222' }
    if (label.startsWith('V')) return { approved: true, head: 'ddd3333', tests: '12 passed', newFailures: [], ciRan: true, acceptance }
    if (label.startsWith('lens')) return { findings: [], emptyBecause: 'read everything' }
    if (label.startsWith('R')) return { items: [], noChange: true }
    if (label.startsWith('E')) return { done: true, branch: 'b', buildPass: true, testsPass: true, notes: '' }
    throw new Error(`no response for ${label}`)
  }
}

const fns = await pure(SCRIPT, "if (args.stage === 'plan') {", ['formWaves', 'windowsOfPart', 'wavesOfParts', 'waveQueue', 'worthWaves'], argsPlan)

test('formWaves splits by dependency and by file, and isolates global effect', () => {
  const waves = fns.formWaves([t('A', ['src/a.py']), t('B', ['src/b.py']), t('C', ['src/a.py']), t('D', ['src/d.py'], ['A']), t('E', ['pyproject.toml']), t('F', ['src/f.py'])])
  assert.deepEqual(waves.map((w) => w.map((x) => x.id)), [['A', 'B'], ['C', 'D'], ['E'], ['F']])
})

test('red window goes from the producer to the consumer wave, not including the one that closes it', () => {
  const part = { id: 'P1', tasks: [t('T1', ['src/type.ts'], ['none'], { contract: [{ symbol: 'Order', consumers: ['test/handler.test.ts'] }] }), t('T2', ['src/b.ts'], ['T1']), t('T3', ['test/handler.test.ts'], ['T2'])] }
  const w = fns.windowsOfPart(part, fns.formWaves(part.tasks))
  assert.deepEqual(w, { red: [0, 1], errors: [] })
})

test('consumer with no owner in the part invalidates the plan; consumer in the task itself opens no window', () => {
  const orphan = { id: 'P1', tasks: [t('T1', ['src/type.ts'], ['none'], { contract: [{ symbol: 'Order', consumers: ['test/sqlite.test.ts'] }] }), t('T2', ['src/b.ts'], ['T1'])] }
  const w = fns.windowsOfPart(orphan, fns.formWaves(orphan.tasks))
  assert.equal(w.errors.length, 1)
  assert.match(w.errors[0], /T1 changes Order.*test\/sqlite\.test\.ts/)
  assert.match(fns.wavesOfParts([orphan])[0].waveError, /sqlite/)
  const own = { id: 'P1', tasks: [t('T1', ['src/type.ts', 'test/sqlite.test.ts'], ['none'], { contract: [{ symbol: 'Order', consumers: ['test/sqlite.test.ts'] }] })] }
  assert.deepEqual(fns.windowsOfPart(own, fns.formWaves(own.tasks)), { red: [], errors: [] })
})

test('consumer that only appears in a task before the producer does not count as owner', () => {
  const part = { id: 'P1', tasks: [t('T0', ['test/x.test.ts']), t('T1', ['src/type.ts'], ['T0'], { contract: [{ symbol: 'S', consumers: ['test/x.test.ts'] }] })] }
  assert.equal(fns.windowsOfPart(part, fns.formWaves(part.tasks)).errors.length, 1)
})

test('stage plan returns invalid when Q leaves a consumer with no owner', async () => {
  const parts = [{ id: 'P1', branch: 'b1', scope: 'e', tasks: [t('T1', ['src/type.ts'], ['none'], { contract: [{ symbol: 'Order', consumers: ['test/sqlite.test.ts'] }] })] }]
  const { output, calls } = await run(SCRIPT, argsPlan, (label) => label.startsWith('P ') ? { file: 'f', parts, hours: 8 } : { file: 'r', corrections: [], juniorExecutable: true, plans: [{ file: 'f', parts }] })
  assert.deepEqual(output.invalid, ['100'])
  assert.match(byLabel(calls, 'Q')[0].prompt, /reverse grep/)
  assert.match(byLabel(calls, 'P ')[0].prompt, /contract\[\{symbol, consumers\}\]/)
})

const windowPart = () => [{ id: 'P1', branch: 'p1', scope: 'e', tasks: [
  t('T1', ['src/type.py'], ['none'], { contract: [{ symbol: 'Order', consumers: ['tests/test_c.py'] }] }),
  t('T2', ['src/b.py'], ['T1']), t('T3', ['tests/test_c.py'], ['T1']), t('T4', ['src/d.py'], ['T1']),
] }]

test('chain: a wave inside the window only runs tests by path, the one that closes it runs the full validation', async () => {
  const { output, calls, errors } = await run(SCRIPT, argsChain([unit(windowPart())]), base())
  assert.deepEqual(errors, [])
  const integ = byLabel(calls, 'integrate')
  assert.equal(integ.length, 2)
  assert.match(integ[0].prompt, /Red window planned/)
  assert.doesNotMatch(integ[0].prompt, /Run once: pytest -q/)
  assert.match(integ[1].prompt, /Run once: pytest -q/)
  assert.match(byLabel(calls, 'X ')[0].prompt, /Test by path: pytest <paths> -q/)
  assert.equal(output.failed.length, 0)
  assert.equal(output.repos[0].ledger.redWindows, 1)
  assert.deepEqual(output.repos[0].proveInEnvironment, ['AC2'])
  assert.equal(byLabel(calls, 'lens').length, 3)
})

const threeLoose = () => [{ id: 'P1', branch: 'p1', scope: 'e', tasks: [t('A', ['a.py']), t('B', ['b.py']), t('C', ['c.py'])] }]
const integrateWithQuestion = () => {
  let n = 0
  return (label, prompt) => {
    const ids = idsOfWave(prompt)
    n++
    return n === 1
      ? { green: true, committed: ['A', 'C'], invalidated: [{ id: 'B', reason: 'question' }], head: 'h1', tests: '11 passed' }
      : { green: true, committed: ids, invalidated: [], head: `h${n}`, tests: '12 passed' }
  }
}
const questionOnB = (label) => ({ taskId: executorTask(label), done: label.endsWith(' B') ? false : true, filesTouched: [], testsPass: true, question: label.endsWith(' B') ? 'which status?' : undefined })

test('executor question goes to the decider, who amends the plan and the chain continues', async () => {
  let execB = 0
  const { output, calls, errors } = await run(SCRIPT, argsChain([unit(threeLoose())]), base({
    'X ': (label) => label.endsWith(' B') && ++execB > 1 ? { taskId: 'B', done: true, filesTouched: [], testsPass: true } : questionOnB(label),
    integrate: integrateWithQuestion(),
    decider: () => ({ action: 'amend', level: 'plan', reason: 'spec 3.2 fixes status 91', anchor: 'spec:3.2', tasks: [t('B', ['b.py'])] }),
  }))
  assert.deepEqual(errors, [])
  const dec = byLabel(calls, 'decider')
  assert.equal(dec.length, 1)
  assert.equal(dec[0].model, 'opus')
  assert.ok(calls.every((c) => ['opus', 'sonnet'].includes(c.model)))
  assert.match(dec[0].prompt, /executor question: B: which status\?/)
  assert.equal(output.failed.length, 0)
  assert.equal(output.repos[0].amendments.length, 1)
  assert.equal(output.repos[0].amendments[0].anchor, 'spec:3.2')
  assert.ok(output.repos[0].parts)
  assert.match(byLabel(calls, 'PR ')[0].prompt, /decider amendments/)
})

test('decider that escalates stops the unit and returns a ready resume', async () => {
  const { output } = await run(SCRIPT, argsChain([unit(threeLoose())]), base({
    'X ': questionOnB,
    integrate: integrateWithQuestion(),
    decider: () => ({ action: 'escalate', level: 'contract', reason: 'the new field changes the contract with the integrator: who approves?', anchor: '', tasks: [] }),
  }))
  assert.equal(output.repos.length, 0)
  assert.match(output.failed[0].reason, /escalated to the human \(contract\)/)
  assert.deepEqual(output.failed[0].resume, { wt: '/wt/org-api/100', head: 'h1', part: 'P1', doneBefore: ['A', 'C'] })
})

test('amendment without an anchor does not count, and the light regime limit of amendments is 1', async () => {
  const noAnchor = await run(SCRIPT, argsChain([unit(threeLoose())]), base({
    'X ': questionOnB, integrate: integrateWithQuestion(),
    decider: () => ({ action: 'amend', level: 'plan', reason: 'I think it is 91', anchor: '', tasks: [t('B', ['b.py'])] }),
  }))
  assert.match(noAnchor.output.failed[0].reason, /escalated to the human/)
  const light = await run(SCRIPT, argsChain([unit(threeLoose())], 'light'), base({
    'X ': questionOnB,
    integrate: (label, prompt) => ({ green: true, committed: idsOfWave(prompt).filter((i) => i !== 'B'), invalidated: idsOfWave(prompt).includes('B') ? [{ id: 'B', reason: 'question' }] : [], head: 'h1', tests: 'x' }),
    decider: () => ({ action: 'amend', level: 'plan', reason: 'm', anchor: 'spec:1', tasks: [t('B', ['b.py'])] }),
  }))
  assert.equal(byLabel(light.calls, 'decider').length, 1)
  assert.equal(byLabel(light.calls, 'decider')[0].model, 'opus')
  assert.match(light.output.failed[0].reason, /limit of 1 amendment/)
})

test('red wave outside a window becomes a repair task from the decider', async () => {
  let n = 0
  const { output, calls, errors } = await run(SCRIPT, argsChain([unit(threeLoose())]), base({
    integrate: (label, prompt) => (++n === 1
      ? { green: false, committed: ['A', 'B', 'C'], invalidated: [], head: 'h1', tests: '2 failed', question: 'commit of B breaks tests/test_z.py' }
      : { green: true, committed: idsOfWave(prompt), invalidated: [], head: 'h2', tests: '13 passed' }),
    decider: () => ({ action: 'amend', level: 'plan', reason: 'forgotten consumer', anchor: 'org/api@abc1234:tests/test_z.py:10', tasks: [t('B2', ['tests/test_z.py'])] }),
  }))
  assert.deepEqual(errors, [])
  assert.match(byLabel(calls, 'decider')[0].prompt, /red wave: commit of B breaks/)
  assert.deepEqual(byLabel(calls, 'X ').map((c) => executorTask(c.label)), ['A', 'B', 'C', 'B2'])
  assert.equal(output.repos[0].tests, '12 passed')
  assert.match(byLabel(calls, 'PR ')[0].prompt, /13 passed/)
})

test('resume skips closed parts and committed tasks, without creating a worktree', async () => {
  const parts = [
    { id: 'P1', branch: 'p1', scope: 'e', tasks: [t('A', ['a.py'])] },
    { id: 'P2', branch: 'p2', scope: 'e', tasks: [t('B', ['b.py']), t('C', ['c.py']), t('D', ['d.py'])] },
    { id: 'P3', branch: 'p3', scope: 'e', tasks: [t('E', ['e.py'], ['D'])] },
  ]
  const u = unit(parts, { resume: { wt: '/wt/old', head: 'fff9999', part: 'P2', doneBefore: ['A', 'B'] } })
  const { output, calls, errors } = await run(SCRIPT, argsChain([u]), base({ prep: () => ({ wt: '/wt/old', sha: 'fff9999', baselineGreen: true, tests: '' }) }))
  assert.deepEqual(errors, [])
  const preps = byLabel(calls, 'prep')
  assert.deepEqual(preps.map((c) => c.label), ['prep org/api P2', 'prep org/api P3'])
  assert.match(preps[0].prompt, /resumes part P2 in the existing worktree \/wt\/old/)
  assert.doesNotMatch(preps[0].prompt, /worktree add/)
  assert.deepEqual(byLabel(calls, 'X ').map((c) => executorTask(c.label)), ['C', 'D'])
  assert.match(byLabel(calls, 'PR ')[0].prompt, /--base p1/)
  assert.equal(output.repos[0].worktree, '/wt/old')
})

test('single executor that stops hands the finished tasks to the decider and the rest goes on in waves', async () => {
  const parts = [{ id: 'P1', branch: 'p1', scope: 'e', tasks: [t('A', ['a.py']), t('B', ['b.py'], ['A']), t('C', ['c.py'], ['B'])] }]
  const { output, calls, errors } = await run(SCRIPT, argsChain([unit(parts)]), base({
    'I ': () => ({ done: false, branch: 'p1', buildPass: false, testsPass: false, notes: 'B: missing fixture', doneTasks: ['A'], head: 'i1' }),
    decider: () => ({ action: 'amend', level: 'plan', reason: 'm', anchor: 'spec:2', tasks: [t('B', ['b.py', 'fx.json']), t('C', ['c.py'], ['B'])] }),
  }))
  assert.deepEqual(errors, [])
  assert.match(byLabel(calls, 'decider')[0].prompt, /single executor stopped: B: missing fixture/)
  assert.deepEqual(byLabel(calls, 'X ').map((c) => executorTask(c.label)), ['B', 'C'])
  assert.equal(output.repos.length, 1)
})

test('full panel: a refuted finding with an anchor drops, one without an anchor survives and reaches the architect; E is re-verified', async () => {
  let r = 0
  let lens = 0
  const { output, calls, errors } = await run(SCRIPT, argsChain([unit(threeLoose())]), base({
    'lens correctness': () => (++lens > 1 ? { findings: [], emptyBecause: 'E diff checks out' } : { findings: [
      { id: 'F1', file: 'a.py', claim: 'null blows up', evidence: 'a.py:3', severity: 'blocking' },
      { id: 'F2', file: 'b.py', claim: 'wrong status', evidence: 'b.py:9', severity: 'important' },
    ] }),
    'refute correctness F1': () => ({ refuted: true, anchor: 'org/api@abc1234:a.py:1', reason: 'guard on line 1' }),
    'refute correctness F2': () => ({ refuted: true, reason: 'looks right' }),
    R: () => (++r === 1 ? { items: [{ target: 'b.py', change: 'swap status' }], noChange: false } : { items: [], noChange: true }),
  }))
  assert.deepEqual(errors, [])
  const rs = byLabel(calls, 'R')
  assert.equal(rs.length, 2)
  assert.match(rs[0].prompt, /"id":"F2"/)
  assert.doesNotMatch(rs[0].prompt, /"id":"F1"/)
  assert.match(rs[1].prompt, /git diff ddd3333\.\.HEAD/)
  assert.match(byLabel(calls, 'V2')[0].prompt, /only touches the targets of these items/)
  assert.equal(byLabel(calls, 'lens').length, 6)
  assert.deepEqual([output.repos[0].ledger.findings, output.repos[0].ledger.refuted, output.repos[0].ledger.reviewRounds], [2, 1, 2])
  assert.equal(output.repos[0].approved, true)
})

test('light regime does not run the panel and does a single round', async () => {
  const { calls } = await run(SCRIPT, argsChain([unit(threeLoose())], 'light'), base({ R: () => ({ items: [{ target: 'a.py' }], noChange: false }) }))
  assert.equal(byLabel(calls, 'lens').length, 0)
  assert.equal(byLabel(calls, 'R').length, 1)
  assert.equal(byLabel(calls, 'R')[0].model, 'opus')
})

test('args without commands or with a resume to a nonexistent part fail before any agent', async () => {
  const noCommands = unit(threeLoose())
  delete noCommands.commands
  await assert.rejects(run(SCRIPT, argsChain([noCommands]), base()), /missing commands/)
  await assert.rejects(run(SCRIPT, argsChain([unit(threeLoose(), { resume: { wt: '/w', head: 'h', part: 'PX', doneBefore: [] } })]), base()), /part PX does not exist/)
})
