import { battery, check } from './battery.ts'

// No stored projects are loaded, including during a user-initiated rerun.
self.onmessage = ({ data: { seed } }: MessageEvent<{ seed: number }>) => {
  try {
    const start = performance.now()
    const probes = battery(seed)
    for (const [i, p] of probes.entries()) {
      const out = check(p)
      postMessage({
        type: 'probe',
        entry: {
          id: p.id,
          question: p.question,
          expected: p.expected,
          answer: out.answer,
          status: out.status,
          valid: p.scope.valid,
          known: p.scope.known,
          total: out.total,
          matched: out.matched,
          required: p.gold.length,
          ok: out.complete && out.checked,
        },
        position: i + 1,
        count: probes.length,
      })
    }
    postMessage({ type: 'finish', elapsed: performance.now() - start })
  } catch (err) {
    postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Could not run the diagnostic set.',
    })
  }
}
