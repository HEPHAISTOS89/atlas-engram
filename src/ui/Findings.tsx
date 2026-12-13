import { ArrowUpRight, History, Scissors } from 'lucide-react'
import type { Run, Statement, Scope } from '../engine/model.ts'
import { useWork } from './workspace.ts'

export const ownershipReport = (run: Run) =>
  run.status === 'Derived' &&
  !!run.report?.length &&
  run.steps.some((s) => s.actor === 'Independent ownership audit')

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
                backgroundColor: percent < 0 ? 'var(--red)' : i === 0 ? 'var(--blue)' : '#576961',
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
  if (ownershipReport(run)) {
    const withdrawal = run.challenges?.find((c) => c.kind === 'withdrawal')
    return (
      <>
        <h4 className="trail-heading">Evidence trail</h4>
        <ol className="ownership-path" aria-label="Ownership evidence">
          {articles.map((s, i) => (
            <li
              key={i}
              data-cut={s.refs.some((ref) => withdrawal?.scenario.excluded.includes(ref.doc)) || undefined}
            >
              <div>
                <small>{s.title}</small>
                <p>{s.body}</p>
              </div>
              <div>
                {s.refs.map(({ doc, index }, j) => {
                  const d = e.byId.get(doc),
                    no = run.cited.findIndex((c) => c.doc === doc && c.index === index)
                  if (!d || no < 0 || e.state.get(doc) !== 'Available') return null
                  return (
                    <button
                      type="button"
                      key={j}
                      title={d.title + ' · ' + d.entries[index].locator}
                      onClick={() => showSource(doc, index)}
                    >
                      <span className="sr-only">Open reference </span>
                      <span className="ref-id">{String(no + 1).padStart(2, '0')}</span>
                      <span className="ref-source">{d.title.split(' · ')[0]}</span>
                      {d.title.includes(' · ') && (
                        <span className="sr-only">{d.title.slice(d.title.indexOf(' · '))}</span>
                      )}
                      <ArrowUpRight />
                    </button>
                  )
                })}
              </div>
            </li>
          ))}
        </ol>
      </>
    )
  }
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
  const path = ownershipReport(run)
  return (
    <section className={'challenge-links' + (path ? ' answer-test' : '')} aria-label="Test this answer">
      {!path && <h3>Test this answer</h3>}
      {run.challenges.map((c) => {
        const sources = c.scenario.excluded.filter((id) => !run.scope.excluded.includes(id))
        const cut = c.kind === 'withdrawal'
        const Icon = cut ? Scissors : History
        const name =
          sources.length > 2
            ? sources.length + ' sources'
            : sources.map((id) => e.byId.get(id)?.title || 'source').join(' + ')
        return (
          <button
            className={'item' + (cut ? ' cut-test' : ' date-test')}
            key={c.kind}
            onClick={() => replay(c.scenario)}
          >
            <Icon />
            <span className="item-label">
              {cut ? 'Run without ' + name : 'Rewind to ' + c.scenario.known}
              {!path && (
                <small>
                  {c.effect === 'blocked'
                    ? 'Answer no longer established'
                    : c.effect === 'answer'
                      ? 'Conclusion changes'
                      : 'Evidence changes'}{' '}
                  · rerun question
                </small>
              )}
            </span>
            <ArrowUpRight />
          </button>
        )
      })}
    </section>
  )
}
