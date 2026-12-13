import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flattenHtml } from '../src/engine/html.ts'
import { makeProject, cleared } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { challenge, verifyReview } from '../src/engine/review.ts'
import { investigate } from '../src/engine/investigate.ts'
import { independent } from '../src/engine/analysis/audit.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { financialCase } from '../src/engine/library.ts'

test('An article is not the later headlines beside it; forecasts and figures in the report survive', () => {
  const html =
    '<header>New headlines from 2030</header><main><h1>August 2025</h1><article><p>Guidance for 2027: 12.</p><table><tr><td>Revenue</td><td>14</td></tr></table></article><div><p>Read more</p><ul><li><a href="/news">Later results from 2029</a></li></ul></div></main><section>November 2026 headlines</section>'
  const result = flattenHtml(html)
  assert.doesNotMatch(result, /2030|2029|2026|Read more/)
  assert.match(result, /August 2025/)
  assert.match(result, /Guidance for 2027: 12\./)
  assert.match(result, /Revenue 14/)
})
test('Landmarks are bounded, not a global blacklist for forward-looking or linked statements', () => {
  const text = flattenHtml(
    '<main hidden>Missing</main><div role="main"><p>Read more about our guidance for 2028.</p><p><a>Our 2027 budget</a></p><section><p>Read more</p><ul><li>Adjusted basis: 45</li></ul></section><aside>Accounting caveat</aside><div role="navigation"><a>Future link</a></div></div>',
  )
  assert.match(text, /2028/)
  assert.match(text, /2027/)
  assert.match(text, /45/)
  assert.match(text, /caveat/)
  assert.doesNotMatch(text, /Missing|Future link/)
  assert.match(flattenHtml('<table><tr><td>Standalone</td><td>12</td></tr></table>'), /Standalone 12/)
  assert.throws(
    () => flattenHtml('<main>Only narrative</main><table><tr><td>Omitted units</td></tr></table>'),
    /table/i,
  )
  assert.throws(() => flattenHtml('<main>Issuer A</main><main>Issuer B</main>'), /main/i)
})
function archive(n: number) {
  const project = makeProject('cuts', 'Convergent copies')
  project.docs = parseCollection(
    JSON.stringify({
      sources: Array.from({ length: n }, (_, i) => ({
        title: 'Copy ' + i,
        valid: '2020-01-01',
        known: '2020-01-01',
        text: 'Level: 8 m',
      })),
    }),
  )
  return { project, run: investigate(project, cleared(), 'Level'), kind: 'withdrawal' as const }
}
test('The challenger can discover a correlated support cut, without accepting an invented witness', () => {
  for (const n of [3, 4, 7, 11]) {
    const brief = archive(n)
    const r = challenge(brief)
    assert.equal(r.scenario?.excluded.length, n)
    assert.ok(r.trials <= 12)
    assert.equal(r.effect, 'blocked')
    assert.ok(verifyReview(brief, r))
    assert.equal(verifyReview(brief, { ...r, trials: r.trials - 1 }), false)
    assert.equal(verifyReview(brief, { ...r, trace: { ...r.trace, detail: 'Guaranteed.' } }), false)
    assert.equal(
      verifyReview(brief, {
        ...r,
        scenario: { ...r.scenario!, excluded: [...r.scenario!.excluded, 'unrelated'] },
      }),
      false,
    )
    assert.deepEqual(brief.run.scope.excluded, [])
  }
})
test('A primary evidence edit cannot be certified merely because the graph and arithmetic agree', () => {
  const p = financialCase(),
    original = investigate(p, cleared(), p.question)
  const r = original.cited.find((r) => p.docs.find((d) => d.id === r.doc)?.format === 'CSV')!
  const d = p.docs.find((d) => d.id === r.doc)!
  const x = d.entries[r.index]
  assert.ok(d.text.includes(x.quote))
  d.text = d.text.replace(x.quote, 'altered,42')
  assert.equal(independent(evaluate(p), original).ok, false)
  assert.equal(investigate(p, cleared(), p.question).status, 'Unknown')
})
test('The auditor rereads a numeric CSV cell instead of trusting the extracted value', () => {
  const p = makeProject('scope', 'Numerals')
  p.docs = parseCollection(
    JSON.stringify({
      sources: [
        {
          title: 'Store',
          format: 'CSV',
          entity: 'Delta',
          valid: '2025-01-01',
          known: '2025-01-01',
          text: 'Metric,2023,2024\nRevenue,"1,700","1,991"',
        },
      ],
    }),
  )
  const study = () => investigate(p, cleared(), 'Delta · Revenue FY2024')
  assert.equal(study().status, 'Reported')
  const field = p.docs[0].entries.find((x) => x.period === 'FY2024')!
  field.value = 1700
  assert.equal(study().status, 'Unknown')
})

test('Statement second reader detects annual-vs-quarter substitution, scale and cross-currency errors', () => {
  const p = makeProject('reader', 'Twelve months')
  p.docs = parseCollection(
    JSON.stringify({
      sources: [
        {
          title: 'Martingale',
          entity: 'Martingale',
          valid: '2025-12-31',
          known: '2026-03-01',
          format: 'PDF',
          text: 'CONSOLIDATED STATEMENTS OF EARNINGS\n(in millions of Canadian dollars)\nThree months ended December 31, Twelve months ended December 31,\n2025 2024 2025 2024\nTotal revenues 111 110 455 417\nNet income 41 34 180 184',
        },
      ],
    }),
  )
  const query = () => investigate(p, cleared(), 'Martingale · Revenue FY2025')
  const r = query()
  assert.equal(r.status, 'Reported')
  assert.equal(independent(evaluate(p), r).originals.cells, 1)
  const x = p.docs[0].entries.find((e) => e.metric === 'Revenue' && e.period === 'FY2025')!
  assert.equal(x.value, 455e6)
  assert.equal(x.unit, 'CAD')
  for (const amount of [111e6, 417e6, 455e3]) {
    x.value = amount
    assert.equal(query().status, 'Unknown')
  }
  x.value = 455e6
  x.unit = 'USD'
  assert.equal(query().status, 'Unknown')
})
test('Even with more than eight dates the historian seeks the earliest surviving support', () => {
  const brief = archive(12)
  for (const [i, d] of brief.project.docs.entries()) d.known = '2020-02-' + String(i + 1).padStart(2, '0')
  const b = {
    project: brief.project,
    run: investigate(brief.project, cleared(), 'Level'),
    kind: 'chronology' as const,
  }
  const r = challenge(b)
  assert.equal(r.trials, 8)
  assert.equal(r.scenario?.known, '2020-01-31')
  assert.equal(r.effect, 'blocked')
  assert.ok(verifyReview(b, r))
})

test('Removing a news rail leaves the physical line of a surviving citation unchanged', () => {
  const html =
    '<div>Site menu</div><main><p>First paragraph</p><aside><p>Latest news</p><ul><li><a>Later promotion</a></li></ul></aside><p>Original disclosure</p></main><section>Other news</section>'
  const clean = flattenHtml(html)
  assert.equal(clean.split('\n')[4], 'Original disclosure')
  assert.equal(clean.replaceAll('\n', ''), 'First paragraphOriginal disclosure')
})
