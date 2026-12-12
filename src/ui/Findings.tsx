import { ArrowUpRight, History, Scissors } from 'lucide-react'
import type { Run, Statement, Scope } from '../engine/model.ts'
import { useWork } from './workspace.ts'

const signs = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
type Values = NonNullable<Statement['series']>
export function Series({ series, range = series }: { series: Values; range?: Values }) {
  const lo = Math.min(0, ...range.map((s) => s.percent)),
    hi = Math.max(0, ...range.map((s) => s.percent))
  const dist = hi - lo || 1
  const origin = (-lo / dist) * 100
  return (
    <div className="change-chart">
      {series.map(({ label, percent }, i) => (
        <div className="change-row" key={i}>
          <span>{label}</span>
          <i aria-hidden="true">
            {lo < 0 && hi > 0 && <span className="zero" style={{ left: origin + '%' }} />}
            <b
              style={{
                left: Math.min(origin, origin + (percent * 100) / dist) + '%',
                width: (Math.abs(percent) * 100) / dist + '%',
                backgroundColor: percent < 0 ? 'var(--red)' : i === 0 ? 'var(--blue)' : '#7390b1',
              }}
            />
          </i>
          <strong>{signs.format(percent)}%</strong>
        </div>
      ))}
    </div>
  )
}
export function StatementList({ run }: { run: Run }) {
  const { showSource, e, inspect } = useWork()
  if (!run.report?.length) return null
  const articles = run.report.filter((s) => s.body !== run.answer || s.series?.length || s.root)
  if (!articles.length) return null
  const range = articles.flatMap((s) => s.series || [])
  return (
    <div className="investigation-result">
      {articles.map((s, i) => (
        <article key={i} className={'claim claim-' + s.kind}>
          <header>
            <h4>{s.title}</h4>
            <small>{s.kind === 'quote' ? 'Source excerpt' : s.kind}</small>
          </header>
          {s.series?.length ? <Series series={s.series} range={range} /> : null}
          {s.body !== run.answer && <p>{s.body}</p>}
          <div className="claim-links">
            {s.refs.map(({ doc, index }, n) => {
              const d = e.byId.get(doc)
              const number = run.cited.findIndex((c) => c.doc === doc && c.index === index)
              if (!d || number < 0 || e.state.get(doc) !== 'Available') return null
              return (
                <button
                  key={n}
                  title={d.title + ' · ' + d.entries[index].locator}
                  onClick={() => showSource(doc, index)}
                  aria-label={'Open reference ' + (number + 1) + ' · ' + d.title}
                >
                  [{number + 1}]
                </button>
              )
            })}
            {s.refs[0] && (
              <button className="text-link" onClick={() => inspect(s.root || s.refs[0].doc)}>
                {s.root ? 'Trace calculation' : 'Trace'} <ArrowUpRight />
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  )
}
export function ChallengeLinks({ run, replay }: { run: Run; replay: (scope: Scope) => void }) {
  const { e } = useWork()
  if (!run.challenges?.length) return null
  return (
    <section className="challenge-links">
      <h3>Test this answer</h3>
      {run.challenges.map((c) => {
        const sources = c.scenario.excluded.filter((id) => !run.scope.excluded.includes(id))
        const Icon = c.kind === 'withdrawal' ? Scissors : History
        return (
          <button className="item" key={c.kind} onClick={() => replay(c.scenario)}>
            <Icon />
            <span className="item-label">
              {c.kind === 'withdrawal'
                ? 'Run without ' + sources.map((id) => e.byId.get(id)?.title).join(' + ')
                : 'Rewind to ' + c.scenario.known}
              <small>
                {c.effect === 'blocked'
                  ? 'Answer no longer established'
                  : c.effect === 'answer'
                    ? 'Conclusion changes'
                    : 'Evidence changes'}{' '}
                · rerun question
              </small>
            </span>
            <ArrowUpRight />
          </button>
        )
      })}
    </section>
  )
}
