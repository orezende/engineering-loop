import { readFileSync } from 'node:fs'

const AsyncFunction = (async () => {}).constructor
const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace('export const meta', 'const meta')

export async function run(file, args, respond) {
  const calls = []
  const logs = []
  const errors = []
  const agent = async (prompt, opts) => {
    calls.push({ prompt, ...opts })
    return respond(opts.label, prompt, opts)
  }
  const parallel = (thunks) => Promise.all(thunks.map(async (t) => {
    try { return await t() } catch (e) { errors.push(e.message); return null }
  }))
  const pipeline = (items, ...stages) => Promise.all(items.map(async (item, i) => {
    let prev = item
    try {
      for (const s of stages) prev = await s(prev, item, i)
      return prev
    } catch (e) { errors.push(e.message); return null }
  }))
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'budget', source(file))
  const output = await fn(args, agent, parallel, pipeline, () => {}, (m) => logs.push(m), { total: null })
  return { output, calls, logs, errors }
}

export async function pure(file, marker, names, args) {
  const src = source(file)
  const cut = src.indexOf(marker)
  if (cut < 0) throw new Error(`marker not found: ${marker}`)
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'phase', 'log', 'budget', `${src.slice(0, cut)}\nreturn { ${names.join(', ')} }`)
  return fn(args, null, null, null, () => {}, () => {}, { total: null })
}

export const byLabel = (calls, prefix) => calls.filter((c) => c.label.startsWith(prefix))
