export const meta = {
  name: 'engineering-loop-chain',
  description: 'Plan and QA (stage plan) or chain of PRs in waves with a decider in the middle, resume and panel review (stage chain), always after H1',
  phases: [
    { title: 'Plan' },
    { title: 'QA' },
    { title: 'Chain' },
    { title: 'Review' },
  ],
}

const requireFields = (target, fields, where) => fields.forEach((f) => { if (target[f] === undefined || target[f] === '') throw new Error(`${where}: missing ${f}`) })
requireFields(args, ['stage', 'regime', 'preamble', 'outDir', 'templates', 'units'], 'args')
if (args.stage === 'chain') {
  requireFields(args, ['wtRoot'], 'args')
  if (!args.wtRoot.startsWith('/')) throw new Error('args.wtRoot must be absolute and outside any clone')
  requireFields(args.templates, ['i', 'wave', 'v', 'r'], 'args.templates')
  args.units.forEach((u, i) => {
    requireFields(u, ['pbi', 'repo', 'clone', 'base', 'plan', 'spec', 'parts', 'commands'], `args.units[${i}]`)
    requireFields(u.commands, ['install', 'suite', 'testByPath'], `args.units[${i}].commands`)
    if (u.resume) {
      requireFields(u.resume, ['wt', 'head', 'part', 'doneBefore'], `args.units[${i}].resume`)
      if (!u.parts.some((p) => p.id === u.resume.part)) throw new Error(`args.units[${i}].resume: part ${u.resume.part} does not exist in the plan`)
    }
  })
} else {
  requireFields(args.templates, ['p', 'q'], 'args.templates')
  args.units.forEach((u, i) => requireFields(u, ['pbi', 'spec', 'dir', 'estimateD2'], `args.units[${i}]`))
}

const FULL = args.regime === 'full'
const DECIDER = 'opus'
const EXECUTOR = 'sonnet'
const CRITIC = 'opus'
const MAX_AMENDMENTS = args.maxAmendments ?? (FULL ? 2 : 1)
const MAX_ROUNDS = FULL ? 2 : 1

const PREAMBLE = `${args.preamble}
Write only in ${args.outDir} or in the worktree you were given. Never touch the repo's main clone. Plan gap or ambiguous contract: stop and return the question, do not improvise.`

const LIST = { type: 'array', items: { type: 'object' } }
const STRS = { type: 'array', items: { type: 'string' } }
const obj = (props, required) => ({ type: 'object', properties: props, required })

const CONTRACT = obj({ symbol: { type: 'string' }, consumers: STRS }, ['symbol', 'consumers'])
const TASK = obj({ id: { type: 'string' }, files: STRS, dependsOn: STRS, solo: { type: 'boolean' }, contract: { type: 'array', items: CONTRACT } }, ['id', 'files', 'dependsOn'])
const PART = obj({ id: { type: 'string' }, branch: { type: 'string' }, scope: { type: 'string' }, tasks: { type: 'array', items: TASK } }, ['id', 'branch', 'scope', 'tasks'])
const PARTS = { type: 'array', items: PART }
const PLAN = obj({ file: { type: 'string' }, parts: PARTS, hours: { type: 'number' } }, ['file', 'parts', 'hours'])
const QA = obj({ file: { type: 'string' }, corrections: LIST, juniorExecutable: { type: 'boolean' }, plans: { type: 'array', items: obj({ file: { type: 'string' }, parts: PARTS }, ['file', 'parts']) } }, ['file', 'corrections', 'juniorExecutable', 'plans'])
const PREP = obj({ wt: { type: 'string' }, sha: { type: 'string' }, baselineGreen: { type: 'boolean' }, tests: { type: 'string' }, notes: { type: 'string' } }, ['wt', 'sha', 'baselineGreen', 'tests'])
const EXEC = obj({ taskId: { type: 'string' }, done: { type: 'boolean' }, filesTouched: STRS, testsRun: { type: 'string' }, testsPass: { type: 'boolean' }, deviations: LIST, question: { type: 'string' }, notes: { type: 'string' } }, ['taskId', 'done', 'filesTouched', 'testsPass'])
const REASONS = ['null-executor', 'collision', 'outside-files', 'done-false', 'question']
const RETRYABLE = new Set(['null-executor', 'collision'])
const INTEGRATION = (tasks) => {
  const ID = { type: 'string', enum: tasks.map((t) => t.id) }
  const INVALIDATED = obj({ id: ID, reason: { type: 'string', enum: REASONS } }, ['id', 'reason'])
  return obj({ green: { type: 'boolean' }, committed: { type: 'array', items: ID }, invalidated: { type: 'array', items: INVALIDATED }, head: { type: 'string' }, tests: { type: 'string' }, question: { type: 'string' }, notes: { type: 'string' } }, ['green', 'committed', 'invalidated', 'head', 'tests'])
}
const RESULT = obj({ done: { type: 'boolean' }, branch: { type: 'string' }, prUrl: { type: 'string' }, buildPass: { type: 'boolean' }, testsPass: { type: 'boolean' }, ciRan: { type: 'boolean' }, deviations: LIST, notes: { type: 'string' } }, ['done', 'branch', 'buildPass', 'testsPass', 'notes'])
const RESULT_I = obj({ ...RESULT.properties, doneTasks: STRS, head: { type: 'string' } }, [...RESULT.required, 'doneTasks', 'head'])
const DECISION = obj({ action: { type: 'string', enum: ['amend', 'escalate'] }, level: { type: 'string', enum: ['plan', 'spec', 'contract', 'environment'] }, reason: { type: 'string' }, anchor: { type: 'string' }, tasks: { type: 'array', items: TASK } }, ['action', 'level', 'reason', 'anchor', 'tasks'])
const ACCEPTANCE_ITEM = obj({ ac: { type: 'string' }, test: { type: 'string' }, passed: { type: 'boolean' }, proof: { type: 'string', enum: ['test', 'environment', 'no-proof'] } }, ['ac', 'passed', 'proof'])
const VERIFICATION = obj({ approved: { type: 'boolean' }, head: { type: 'string' }, tests: { type: 'string' }, newFailures: LIST, preExistingFailures: LIST, ciRan: { type: 'boolean' }, acceptance: { type: 'array', items: ACCEPTANCE_ITEM }, outsidePlan: STRS }, ['approved', 'head', 'tests', 'newFailures', 'ciRan', 'acceptance'])
const FINDING = obj({ id: { type: 'string' }, file: { type: 'string' }, line: { type: 'number' }, claim: { type: 'string' }, evidence: { type: 'string' }, severity: { type: 'string', enum: ['blocking', 'important', 'minor'] } }, ['id', 'file', 'claim', 'evidence', 'severity'])
const FINDINGS = obj({ findings: { type: 'array', items: FINDING }, emptyBecause: { type: 'string' } }, ['findings'])
const VERDICT = obj({ refuted: { type: 'boolean' }, anchor: { type: 'string' }, reason: { type: 'string' } }, ['refuted', 'reason'])
const REFACTOR = obj({ items: LIST, noChange: { type: 'boolean' }, discarded: LIST }, ['items', 'noChange'])

const GLOBAL_EFFECT = [
  /(^|\/)package\.json$/, /(^|\/)package-lock\.json$/, /(^|\/)(yarn\.lock|pnpm-lock\.yaml)$/, /(^|\/)tsconfig[^/]*\.json$/,
  /(^|\/)(jest|vitest)\.config\.[^/]+$/, /(^|\/)\.cdsrc[^/]*\.json$/, /(^|\/)mta\.yaml$/, /\.mtaext$/, /\.cds$/, /\.csv$/,
  /(^|\/)_i18n\//, /(^|\/)migrations?\//, /(^|\/)\.env[^/]*$/, /(^|\/)(eslint|\.eslintrc|\.prettierrc|prettier\.config|biome)[^/]*$/,
  /(^|\/)(pyproject\.toml|requirements[^/]*\.txt|poetry\.lock|uv\.lock|setup\.(py|cfg)|conftest\.py|pytest\.ini|tox\.ini)$/,
]

async function runChecked(prompt, opts) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await agent(prompt, opts)
    if (r) return r
    log(`${opts.label}: null output, rerunning`)
  }
  throw new Error(`${opts.label}: blocked after 2 attempts`)
}

const normalize = (path) => path.trim().replace(/^(\.\/)+/, '').replace(/\/{2,}/g, '/')
const pathPrefix = (path) => normalize(path).split(/[*{[]/)[0].replace(/\/+$/, '')
const conflict = (a, b) => {
  const pa = pathPrefix(a)
  const pb = pathPrefix(b)
  return !pa || !pb || pa === pb || pa.startsWith(`${pb}/`) || pb.startsWith(`${pa}/`)
}
const isSolo = (t) =>
  t.solo === true ||
  !t.files.length ||
  t.files.some((f) => f.includes('?') || f.trim().startsWith('/') || GLOBAL_EFFECT.some((re) => re.test(normalize(f))))

function formWaves(tasks, satisfied = new Set()) {
  const ids = tasks.map((t) => t.id)
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i)
  if (duplicate) throw new Error(`duplicate id in the part: ${duplicate}`)
  const waveOf = new Map()
  const waves = []
  let floor = 0
  for (const t of tasks) {
    const deps = t.dependsOn.filter((d) => d !== 'none' && !satisfied.has(d))
    const missing = deps.find((d) => !waveOf.has(d))
    if (missing) throw new Error(`${t.id} depends on ${missing}, which does not come before it in this part or in an earlier part`)
    let target
    if (isSolo(t)) {
      target = Math.max(floor, waves.length)
      floor = target + 1
    } else {
      target = floor
      for (const d of deps) target = Math.max(target, waveOf.get(d) + 1)
      for (const other of tasks) {
        if (waveOf.has(other.id) && t.files.some((f) => other.files.some((g) => conflict(f, g)))) target = Math.max(target, waveOf.get(other.id) + 1)
      }
    }
    waveOf.set(t.id, target)
    while (waves.length <= target) waves.push([])
    waves[target].push(t)
  }
  return waves.filter((w) => w.length)
}

function windowsOfPart(part, waves) {
  const waveOf = new Map()
  waves.forEach((w, i) => w.forEach((t) => waveOf.set(t.id, i)))
  const at = (t) => (waveOf.has(t.id) ? waveOf.get(t.id) : -1)
  const red = new Set()
  const errors = []
  for (const t of part.tasks) {
    for (const c of t.contract || []) {
      for (const consumer of c.consumers) {
        if (t.files.some((f) => conflict(f, consumer))) continue
        const owners = part.tasks.filter((o) => o.id !== t.id && (at(o) === -1 || at(o) >= at(t)) && o.files.some((f) => conflict(f, consumer)))
        if (!owners.length) {
          errors.push(`${t.id} changes ${c.symbol} and the consumer ${consumer} is not in the Files of any task of part ${part.id} in the same wave or later`)
          continue
        }
        const closes = Math.min(...owners.map(at))
        for (let i = Math.max(0, at(t)); i < closes; i++) red.add(i)
      }
    }
  }
  return { red: [...red].sort((a, b) => a - b), errors }
}

const wavesOfParts = (parts) => {
  const done = new Set()
  return parts.map((part) => {
    let marked
    try {
      const waves = formWaves(part.tasks, done)
      const windows = windowsOfPart(part, waves)
      marked = { ...part, waves: waves.map((w) => w.map((t) => t.id)), redWindows: windows.red }
      if (windows.errors.length) marked.waveError = windows.errors.join('; ')
    } catch (e) {
      marked = { ...part, waveError: e.message }
    }
    part.tasks.forEach((t) => done.add(t.id))
    return marked
  })
}

function waveQueue(part, done) {
  const pending = part.tasks.filter((t) => !done.has(t.id))
  const waves = formWaves(pending, done)
  const windows = windowsOfPart(part, waves)
  if (windows.errors.length) throw new Error(`invalid plan in ${part.id}: ${windows.errors.join('; ')}`)
  return waves.map((tasks, i) => ({ tasks, red: windows.red.includes(i) }))
}

const worthWaves = (queue) => queue.some((w) => w.tasks.length > 1) && queue.length * 3 <= queue.flatMap((w) => w.tasks).length * 2

if (args.stage === 'plan') {
  phase('Plan')
  const plans = await pipeline(args.units,
    (_, u) => runChecked(`${PREAMBLE}\nPhase P, junior-executable plan for PBI ${u.pbi} from ${u.spec} and ${args.outDir}/00-consistency.md.\n${args.templates.p}\nContract: every task that changes an exported symbol, signature, enum, schema or shape declares contract[{symbol, consumers}], with consumers = every src and test file that stops compiling or passing (reverse grep of the symbol at the pinned ref, command in the plan). Each consumer goes in the Files of the task itself or of a task of the same part that comes in the same wave or later: the script treats the interval as a red window and only demands the full suite in the wave that closes it. A consumer with no owner in the part invalidates the plan.\nSave to ${u.dir}/04-impl-plan.md`,
      { label: `P ${u.pbi}`, phase: 'Plan', schema: PLAN, model: DECIDER, effort: 'xhigh' }),
  )
  const ready = args.units.map((u, i) => plans[i] && { pbi: u.pbi, estimateD2: u.estimateD2, ...plans[i], parts: wavesOfParts(plans[i].parts) }).filter(Boolean)
  phase('QA')
  const qa = await runChecked(`${PREAMBLE}\nPhase Q, simulate the executor task by task and fix every artifact.\n${args.templates.q}\nPlans, waves and red windows computed by the script (waveError = invalid plan: fix Depends-on, Files or contract): ${JSON.stringify(ready.map((p) => ({ file: p.file, parts: p.parts.map((x) => ({ id: x.id, waves: x.waves, redWindows: x.redWindows, waveError: x.waveError })) })))}\nContract check, mandatory: for each symbol that any task changes (declared in contract or not), run the reverse grep over src and tests at the pinned ref and confirm that every file hit is in consumers and in the Files of a task of the same part. If one is missing: add the task or the file. Also simulate the full suite at the end of each wave outside a red window, not just the task.\nReturn in plans the final parts of each plan, with Files, Depends-on, solo and contract as they ended up after your corrections; the ## Waves section of each plan is written by you from them.\nSave the index to ${args.outDir}/README.md`,
    { label: 'Q', phase: 'QA', schema: QA, model: DECIDER, effort: 'xhigh' })
  const finals = ready.map((p) => {
    const q = qa.plans.find((x) => x.file === p.file)
    return q ? { ...p, parts: wavesOfParts(q.parts) } : p
  })
  return {
    gate: 'plan ratification',
    plans: finals,
    qa,
    backToH1: finals.filter((p) => p.hours > 1.5 * p.estimateD2).map((p) => p.pbi),
    invalid: finals.filter((p) => p.parts.some((x) => x.waveError)).map((p) => p.pbi),
    noPlan: args.units.filter((_, i) => !plans[i]).map((u) => u.pbi),
  }
}

const unitWorktree = (u) => (u.resume ? u.resume.wt : `${args.wtRoot}/${u.repo.replace(/\//g, '-')}/${u.pbi}`)
const validation = (u) => [u.commands.build, u.commands.types, u.commands.suite].filter(Boolean).join(' && ')

const newCtx = (u) => ({
  done: new Set(u.resume ? u.resume.doneBefore : []),
  parts: u.parts.map((p) => ({ ...p, tasks: [...p.tasks] })),
  wt: unitWorktree(u),
  head: u.resume ? u.resume.head : '',
  part: u.resume ? u.resume.part : u.parts[0].id,
  tests: '',
  prs: [],
  amendments: [],
  ledger: { waves: 0, redWindows: 0, invalidated: [], findings: 0, refuted: 0, reviewRounds: 0, lensesWithoutOutput: [] },
})

const PREPARATION = {
  create: (u, part, base) => `Integrator of unit ${u.pbi} of repo ${u.repo} (clone ${u.clone}). Step 0: git -C ${u.clone} fetch origin; gh pr list --state all on the paths of the part. Create the unit's worktree OUTSIDE any clone: git -C ${u.clone} worktree add -b ${part.branch} ${unitWorktree(u)} ${base} (if the path or branch already exists from an earlier round: stop and return baselineGreen=false with the state in notes; the next round enters through resume). Run the real install (${u.commands.install}, no dependency symlinks) and the baseline: ${validation(u)}. Finish with an empty git status --porcelain. Report real numbers.`,
  open: (u, part, base) => `Integrator opens part ${part.id} in worktree ${unitWorktree(u)}: git -C ${unitWorktree(u)} switch -c ${part.branch}. Run ${u.commands.install} only if the dependency manifest or lockfile changed in ${base}; with no new baseline, the green at the end of the previous part stands. Return baselineGreen=true and the HEAD sha.`,
  resume: (u, part) => `Integrator resumes part ${part.id} in the existing worktree ${unitWorktree(u)}, stopped in an earlier round at HEAD ${u.resume.head}. Do not create a worktree or a branch. Check: the worktree exists, is on branch ${part.branch} (if not: git switch ${part.branch}) and git rev-parse HEAD. Dirt left by the dead round in git status --porcelain: discard it with git checkout -- on tracked files and git clean -fd on new ones, only inside this worktree, and list it in notes. Run ${u.commands.install} only if the dependency manifest or lockfile changed. Do not run the suite: the next wave validates. Return baselineGreen=true with the real HEAD sha (different from ${u.resume.head}: explain in notes); worktree missing or branch nonexistent: baselineGreen=false.`,
}

const prep = (u, part, base, mode) => runChecked(`${PREAMBLE}\n${PREPARATION[mode](u, part, base)}`,
  { label: `prep ${u.repo} ${part.id}`, phase: 'Chain', schema: PREP, model: EXECUTOR, effort: 'medium' })

const execute = (u, part, ctx, t) => agent(`${PREAMBLE}\nWave executor, repo ${u.repo}, part ${part.id}, task ${t.id}. Worktree: ${ctx.wt}. Files: ${JSON.stringify(t.files)}. Test by path: ${u.commands.testByPath}.\n${args.templates.wave}\nIn the plan ${u.plan} read only the section of task ${t.id} (grep -n for the title and Read with offset; a section marked Amendment replaces the original); spec and discovery only for targeted lookups. Execute EXACTLY as written, TDD, deviation declared.`,
  { label: `X ${u.repo} ${t.id}`, phase: 'Chain', schema: EXEC, model: EXECUTOR, effort: 'high' })

const integrate = (u, part, ctx, wave, results) => runChecked(`${PREAMBLE}\nIntegrator of wave [${wave.tasks.map((t) => t.id).join(', ')}] of part ${part.id}, worktree ${ctx.wt}. HEAD before the wave: ${ctx.head}.\nDeclared Files: ${JSON.stringify(wave.tasks.map((t) => ({ id: t.id, files: t.files })))}\nExecutor reports (null = executor died): ${JSON.stringify(results)}\n0. git -C ${ctx.wt} log --oneline ${ctx.head}..HEAD: a task of this wave that already has a commit (an earlier integrator round died midway) counts as committed; do not redo it.\n1. Verify with git -C ${ctx.wt} status --porcelain, never from the report. A path outside the union of the Files invalidates whoever declared it (outside-files), or the whole wave if nobody declared it; a path in the Files of B touched by A invalidates A and B (collision). A null report (null-executor), done=false (done-false) or question (question) also invalidates.\n2. An invalidated task loses all its files and the paths that caused the invalidation: git checkout -- <tracked> and git clean -f -- <new>.\n3. Commit per valid task, in wave order, with git add -- of the intersection between its Files and the status, message starting with the id; re-read HEAD before each commit. Never git add -A.\n${wave.red
    ? `4. Red window planned by the plan: the contract changed and the consumers only close in a later wave. Do not run build, type check or the full suite. Run only the tests of the Files of this wave, by path (${u.commands.testByPath}); green=true if they pass.`
    : `4. Run once: ${validation(u)}. Red: reapply the commits one by one until you find the first red one and return green=false with the culprit commit, the test and the message in question; green alone and red together is undeclared coupling. Do not fix it: the plan's decider decides.`}\n5. Finish with an empty git status --porcelain: build or test dirt in a tracked file goes back with git checkout -- and goes to notes.\nEvery task of the wave appears exactly once, in committed or in invalidated.`,
  { label: `integrate ${u.repo} ${part.id}`, phase: 'Chain', schema: INTEGRATION(wave.tasks), model: EXECUTOR, effort: 'medium' })

const closePart = (u, part, ctx, base) => runChecked(`${PREAMBLE}\nIntegrator closes part ${part.id} in worktree ${ctx.wt}: git push -u origin ${part.branch} and gh pr create --base ${base} --head ${part.branch} with a summary, the covered tasks and ${ctx.tests
    ? `this evidence, measured by the last wave's integrator at the current HEAD (do not run it again; buildPass and testsPass come from it): ${ctx.tests}`
    : `the evidence you measure now at the current HEAD: ${validation(u)}`} (PR already open from an earlier round: only push).${ctx.amendments.length ? ` List in the body the decider amendments to the plan: ${JSON.stringify(ctx.amendments.filter((e) => e.part === part.id))}.` : ''} CI that does not trigger for this base: run the literal CI command and attach it in notes (ciRan=false).`,
  { label: `PR ${u.repo} ${part.id}`, phase: 'Chain', schema: RESULT, model: EXECUTOR, effort: 'medium' })

async function decide(u, part, ctx, stop) {
  if (ctx.amendments.length >= MAX_AMENDMENTS) throw new Error(`limit of ${MAX_AMENDMENTS} amendment(s) reached in ${u.repo} ${part.id}. Stop: ${stop}`)
  const pending = part.tasks.filter((t) => !ctx.done.has(t.id))
  const d = await runChecked(`${PREAMBLE}\nYou are the plan's decider for PBI ${u.pbi}, repo ${u.repo}. The chain stopped at part ${part.id} (worktree ${ctx.wt}, HEAD ${ctx.head}, clean tree).\nStop: ${stop}\nTasks already committed: ${JSON.stringify([...ctx.done])}\nTasks of this part not yet committed: ${JSON.stringify(pending)}\nEarlier amendments: ${JSON.stringify(ctx.amendments)}\nRead the plan ${u.plan} and the spec ${u.spec}, and check in the worktree's code what the stop claims (read only in the worktree).\nYou only amend the PLAN, and only when the answer follows from the spec ratified at H1: anchor required (spec section or repo@sha7:file:line). Changing a contract between services, a ratified decision, the scope or an acceptance criterion, or depending on an environment, credential or person: action=escalate, with the level and the literal question to the human in reason.\nIf you amend: write in ${u.plan} each new or corrected task in a section "Amendment ${ctx.amendments.length + 1}: <id>" with the complete package (Part, Files, Depends-on, contract, TDD, literal command, done criterion) and the answer to the executor's question inside the task's section. Red wave: the commits are already in HEAD; write the repair task (new id, e.g. T13b) that closes the suite. Wrong Files: fix the Files. Return in tasks the COMPLETE list of the tasks of this part not yet committed, in execution order, the intact ones repeated as they are. The last wave must close with ${validation(u)} green.`,
    { label: `decider ${u.repo} ${part.id}`, phase: 'Chain', schema: DECISION, model: DECIDER, effort: 'xhigh' })
  if (d.action !== 'amend' || d.level !== 'plan' || !d.tasks.length || !d.anchor) throw new Error(`escalated to the human (${d.level}) in ${u.repo} ${part.id}: ${d.reason}. Stop: ${stop}`)
  const duplicate = d.tasks.find((t) => ctx.done.has(t.id))
  if (duplicate) throw new Error(`invalid amendment in ${u.repo} ${part.id}: ${duplicate.id} is already committed`)
  part.tasks = [...part.tasks.filter((t) => ctx.done.has(t.id)), ...d.tasks]
  ctx.amendments.push({ part: part.id, stop, reason: d.reason, anchor: d.anchor, tasks: d.tasks.map((t) => t.id) })
  log(`${u.repo} ${part.id}: decider amendment ${ctx.amendments.length}/${MAX_AMENDMENTS} (${d.anchor})`)
}

async function partInWaves(u, part, base, ctx, initialQueue) {
  let queue = initialQueue
  const repeated = new Set()
  while (queue.length) {
    const wave = queue.shift()
    const reports = wave.tasks.length === 1 ? [await execute(u, part, ctx, wave.tasks[0])] : await parallel(wave.tasks.map((t) => () => execute(u, part, ctx, t)))
    const r = await integrate(u, part, ctx, wave, reports)
    const loose = wave.tasks.filter((t) => r.committed.includes(t.id) === r.invalidated.some((i) => i.id === t.id))
    if (loose.length) throw new Error(`integrator did not partition ${loose.map((t) => t.id).join(', ')} in ${u.repo} ${part.id}`)
    r.committed.forEach((id) => ctx.done.add(id))
    ctx.head = r.head
    ctx.tests = r.green && !wave.red ? r.tests : ''
    ctx.ledger.waves++
    if (wave.red) ctx.ledger.redWindows++
    r.invalidated.forEach((i) => ctx.ledger.invalidated.push({ part: part.id, ...i }))
    const questions = reports.filter((x) => x && x.question).map((x) => `${x.taskId}: ${x.question}`)
    const hard = r.invalidated.filter((i) => i.reason !== 'question' && (!RETRYABLE.has(i.reason) || repeated.has(i.id)))
    const stop = [
      !r.green && `red wave: ${r.question || r.tests}`,
      questions.length && `executor question: ${questions.join(' | ')}`,
      hard.length && `invalidated tasks: ${hard.map((i) => `${i.id} ${i.reason}`).join(', ')}. ${r.notes || ''}`,
    ].filter(Boolean).join(' || ')
    if (stop) {
      await decide(u, part, ctx, stop)
      queue = waveQueue(part, ctx.done)
      continue
    }
    r.invalidated.forEach((i) => repeated.add(i.id))
    queue.unshift(...wave.tasks.filter((t) => r.invalidated.some((i) => i.id === t.id)).map((t) => ({ tasks: [t], red: wave.red })))
  }
  return closePart(u, part, ctx, base)
}

const simplePart = (u, part, base, ctx, pending) => runChecked(`${PREAMBLE}\nPhase I, repo ${u.repo}, part ${part.id}: ${part.scope}. Work only in worktree ${ctx.wt}, already on branch ${part.branch} with a green baseline: do not create a branch or run a baseline. Tasks to execute, in order: ${pending.map((t) => t.id).join(', ')} (the others of the part are already committed). TDD, deviation declared, one additive commit per task with a message starting with the id, validation with ${validation(u)}, push and PR with base ${base}. If you stop midway: discard what was not committed (git status --porcelain empty), return done=false with the literal question or error in notes. Return doneTasks with the committed ids and head = git rev-parse HEAD.\n${args.templates.i}\nPlan: ${u.plan}`,
  { label: `I ${u.repo} ${part.id}`, phase: 'Chain', schema: RESULT_I, model: EXECUTOR, effort: 'high' })

async function unitChain(u, ctx) {
  let base = u.base
  const resumed = u.resume ? ctx.parts.findIndex((p) => p.id === u.resume.part) : -1
  for (const [i, part] of ctx.parts.entries()) {
    if (i < resumed) {
      base = part.branch
      continue
    }
    ctx.part = part.id
    const p = await prep(u, part, base, i === resumed ? 'resume' : i === 0 ? 'create' : 'open')
    if (!p.baselineGreen) throw new Error(`red baseline in ${u.repo} ${part.id}: ${p.tests} ${p.notes || ''}`)
    Object.assign(ctx, { wt: p.wt, head: p.sha, tests: '' })
    const queue = waveQueue(part, ctx.done)
    const pending = queue.flatMap((w) => w.tasks)
    let r
    if (!pending.length || worthWaves(queue)) {
      r = await partInWaves(u, part, base, ctx, queue)
    } else {
      r = await simplePart(u, part, base, ctx, pending)
      const ok = r.done && r.buildPass && r.testsPass
      pending.filter((t) => ok || r.doneTasks.includes(t.id)).forEach((t) => ctx.done.add(t.id))
      ctx.head = r.head
      if (!ok) {
        await decide(u, part, ctx, `single executor stopped: ${r.notes}`)
        r = await partInWaves(u, part, base, ctx, waveQueue(part, ctx.done))
      }
    }
    if (!r.done || !r.buildPass || !r.testsPass) throw new Error(`${u.repo} ${part.id}: ${r.notes}`)
    ctx.prs.push(r.prUrl)
    ctx.tip = { wt: ctx.wt, branch: part.branch }
    base = part.branch
  }
}

const LENSES = [
  { id: 'correctness', focus: 'logic error, edge case, error and null handling, concurrency, regression in a caller within the blast radius' },
  { id: 'contract-and-acceptance', focus: 'every acceptance criterion and every contract of the spec against the diff: field, type, name, status, order; a criterion with no test that proves it; a test that passes without exercising the criterion; an undeclared deviation from the spec' },
  { id: 'data-and-reversibility', focus: 'fiscal or financial data written wrong, idempotency and reprocessing, duplication, migration and existing data, rollback, version coexistence in the deployOrder, secret or per-environment config' },
]

async function panel(u, ctx, where, range) {
  const perLens = await pipeline(LENSES,
    (lens) => runChecked(`${PREAMBLE}\nAdversarial reviewer, lens ${lens.id}, over git diff ${range} ${where}. You did not write this code and you have not seen the other lenses. Exclusive focus: ${lens.focus}.\nSpec: ${u.spec}. Plan: ${u.plan}.\nEach finding is a falsifiable claim with file, line and evidence (the diff excerpt plus the spec or caller excerpt it contradicts). Style, preference and "could be better" are not findings. Do not write code. No findings: emptyBecause with what you read and how you searched.`,
      { label: `lens ${lens.id} ${u.repo}`, phase: 'Review', schema: FINDINGS, model: CRITIC, effort: 'xhigh' }),
    (res, lens) => parallel(res.findings.map((a) => () => agent(`${PREAMBLE}\nRefuter. Try to knock down this review finding ${where}, reading the code and the spec ${u.spec}: ${JSON.stringify(a)}\nIt only counts as refuted=true with an anchor (repo@sha7:file:line or spec section) proving that the claim is false or that the case does not happen. Without an anchored counter-proof, refuted=false. Read only.`,
      { label: `refute ${lens.id} ${a.id}`, phase: 'Review', schema: VERDICT, model: EXECUTOR, effort: 'high' })
      .then((v) => ({ ...a, lens: lens.id, refuted: Boolean(v && v.refuted && v.anchor), counterProof: v ? v.anchor : undefined })))),
  )
  LENSES.filter((_, i) => !perLens[i]).forEach((l) => {
    ctx.ledger.lensesWithoutOutput.push(l.id)
    log(`${u.repo}: lens ${l.id} without output, review goes on without it`)
  })
  const findings = perLens.filter(Boolean).flat().filter(Boolean)
  ctx.ledger.findings += findings.length
  ctx.ledger.refuted += findings.filter((a) => a.refuted).length
  return findings.filter((a) => !a.refuted)
}

const verify = (u, where, label, extra) => runChecked(`${PREAMBLE}\nPhase V, verifier of repo ${u.repo} ${where}. Run ${validation(u)} and report real numbers, separating new failures from pre-existing ones. Acceptance matrix: for each acceptance criterion of ${u.spec}, the test (file and name) that proves it and whether it passed; a criterion only provable in the environment: proof=environment; a criterion without a test: proof=no-proof and passed=false. Return head = git rev-parse HEAD.${extra}\n${args.templates.v}`,
  { label: `${label} ${u.repo}`, phase: 'Review', schema: VERIFICATION, model: EXECUTOR, effort: 'medium' })

async function review(u, ctx) {
  const tip = ctx.tip
  const where = `in worktree ${tip.wt} (branch ${tip.branch}); do not use the clone or create another worktree`
  let v = await verify(u, where, 'V', '')
  if (!v.approved) return { v, approved: false }
  let range = `${u.base}...${tip.branch}`
  let r
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    ctx.ledger.reviewRounds = round
    const findings = FULL ? await panel(u, ctx, where, range) : []
    r = await runChecked(`${PREAMBLE}\nPhase R, adversarial architect over git diff ${range}, ${where}. Produce a strict refactoring plan. Do not write code.\n${args.templates.r}\nAcceptance matrix measured by the verifier: ${JSON.stringify(v.acceptance)}. A no-proof criterion becomes a plan item (the missing test) or goes to discarded with a reason.${FULL ? `\nPanel findings that survived refutation: ${JSON.stringify(findings)}. Each becomes a plan item or goes to discarded with an anchored reason.` : ''}`,
      { label: `R${round} ${u.repo}`, phase: 'Review', schema: REFACTOR, model: DECIDER, effort: 'xhigh' })
    if (r.noChange) return { v, r, approved: true }
    await runChecked(`${PREAMBLE}\nPhase E, apply ONLY this plan ${where}, additive commit and push, without touching anything outside the target.\n${JSON.stringify(r.items)}`,
      { label: `E${round} ${u.repo}`, phase: 'Review', schema: RESULT, model: EXECUTOR, effort: 'high' })
    const before = v.head
    v = await verify(u, where, `V${round + 1}`, ` Also check that git diff --name-only ${before}..HEAD only touches the targets of these items: ${JSON.stringify(r.items)}; a file outside them goes in outsidePlan and approved=false.`)
    if (!v.approved) return { v, r, approved: false }
    range = `${before}..HEAD`
  }
  return { v, r, approved: true }
}

function groupUnits(units) {
  const owner = units.map((_, i) => i)
  const root = (i) => (owner[i] === i ? i : (owner[i] = root(owner[i])))
  units.forEach((a, i) => units.forEach((b, j) => {
    if (j > i && (a.repo === b.repo || (a.group && a.group === b.group))) owner[root(j)] = root(i)
  }))
  return [...new Set(units.map((_, i) => root(i)))].map((r) => units.filter((_, i) => root(i) === r))
}

phase('Chain')
const outputs = (await pipeline(groupUnits(args.units),
  async (group) => {
    const batch = []
    for (const u of group) {
      const ctx = newCtx(u)
      if (u.group && batch.some((x) => x.error && x.u.group === u.group)) {
        batch.push({ u, ctx, didNotRun: true, error: `did not run: an earlier unit of group ${u.group} failed` })
        continue
      }
      try {
        await unitChain(u, ctx)
        batch.push({ u, ctx, ...(await review(u, ctx)) })
      } catch (e) {
        batch.push({ u, ctx, error: e.message })
      }
    }
    return batch
  },
)).filter(Boolean).flat()

const amendedParts = (x) => (x.ctx.amendments.length ? x.ctx.parts : undefined)

return {
  gate: 'human validation, merge by deployOrder and stage proof of workflow-close; remove each unit\'s worktree only after the review is approved',
  repos: outputs.filter((x) => !x.error).map((x) => ({
    repo: x.u.repo,
    pbi: x.u.pbi,
    approved: x.approved,
    prs: x.ctx.prs,
    tests: x.v.tests,
    acceptance: x.v.acceptance,
    unproven: x.v.acceptance.filter((a) => a.proof === 'no-proof').map((a) => a.ac),
    proveInEnvironment: x.v.acceptance.filter((a) => a.proof === 'environment').map((a) => a.ac),
    discardedByArchitect: x.r ? x.r.discarded || [] : [],
    amendments: x.ctx.amendments,
    parts: amendedParts(x),
    ledger: x.ctx.ledger,
    worktree: x.ctx.tip.wt,
  })),
  failed: outputs.filter((x) => x.error).map((x) => ({
    unit: `${x.u.repo} ${x.u.pbi}`,
    reason: x.error,
    prs: x.ctx.prs,
    amendments: x.ctx.amendments,
    parts: amendedParts(x),
    ledger: x.ctx.ledger,
    worktree: x.ctx.wt,
    resume: x.didNotRun || !x.ctx.head ? undefined : { wt: x.ctx.wt, head: x.ctx.head, part: x.ctx.part, doneBefore: [...x.ctx.done] },
  })),
}
