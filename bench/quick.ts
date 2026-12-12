// Short local reproduction. No remote dependencies, stored traces, cached
// predictions or file reads outside the checked-in fixtures.
import { battery, check } from '../src/evaluation/battery.ts'
import { environment, round, distribution } from './metrics.ts'
const seed = Number(process.argv[2] || '401')
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295)
  throw Error('Use an unsigned 32-bit integer seed.')
const samples = battery(seed)
const data = samples.map((p) => {
  const start = performance.now()
  const r = check(p)
  return {
    id: p.id,
    kind: p.kind,
    domain: p.domain,
    question: p.question,
    expected: p.expected,
    ...r,
    ms: round(performance.now() - start),
  }
})
const errors = data.filter((x) => !x.complete || !x.checked)
const tests = [0, 12, 48, 150].map((distractors) => {
  let n = 0,
    fails = 0
  const cases = []
  for (let i = 0; i < 12; i++) {
    const s = (seed + i * 7919) >>> 0
    const probes = battery(s, distractors).filter((p) => p.project.id === 'unknown-firm')
    const result = probes.map((p) => check(p))
    n += result.length
    const bad = result.filter((r) => !r.complete || !r.checked)
    fails += bad.length
    if (bad.length) cases.push({ seed: s, failures: bad })
  }
  return { distractorDocuments: distractors, attempts: n, complete: n - fails, cases }
})
console.log(
  JSON.stringify(
    {
      runtime: environment(),
      seed,
      local: 'Symbolic investigation and two reviews, no neural models',
      questions: data.length,
      complete: data.length - errors.length,
      leaks: data.reduce((s, x) => s + x.leaks, 0),
      latencyMs: distribution(data.map((x) => x.ms)),
      errors,
      noise: {
        protocol:
          'Same six questions and underlying observations per seed, 12 seeds, similar company names, competing fields and passages. Correlated regressions, not independent samples.',
        tests,
      },
    },
    null,
    2,
  ),
)
if (errors.length || tests.some((x) => x.complete !== x.attempts || x.attempts !== 72)) process.exitCode = 1
