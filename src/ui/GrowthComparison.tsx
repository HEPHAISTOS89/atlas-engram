import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { catalog } from '../engine/analysis/catalog.ts'
import { temporalQuestion } from '../engine/analysis/paths.ts'
import { parseQuestion } from '../engine/analysis/request.ts'
import { present } from '../engine/evidence.ts'
import type { Evaluation, Run } from '../engine/model.ts'
import { StatementList } from './Findings.tsx'
import { useWork } from './workspace.ts'

const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
function display(value: number) {
  if (!value) return '0'
  if (Math.abs(value) < 0.005 || Math.abs(value) >= 100000) return value.toExponential(2)
  return signed.format(value)
}

// Work only from the retained arithmetic steps. A printed answer, a rounded
// headline or a citation's position in the list is not a numeric input.
function comparison(e: Evaluation, run: Run) {
  const series = run.report?.filter((s) => s.series?.length)
  if (run.status !== 'Derived' || !series?.length || run.report?.some((s) => s.kind === 'conflict')) return
  const selected = new Map(
    run.selected.flatMap((id) => {
      const n = e.nodes.get(id)
      return n ? [[id, n] as const] : []
    }),
  )
  const fields = catalog({ ...e, nodes: selected })
  const query = parseQuestion(fields, temporalQuestion(run.scope, run.question).text)
  if (query.unknown || query.task !== 'growth' || query.metrics.length !== 2 || !query.first || !query.last)
    return
  const rows = []
  for (const claim of series) {
    if (claim.kind !== 'calculation' || claim.series?.length !== 2 || claim.proof?.length !== 3) return
    const gap = claim.proof[2]
    if (
      gap.op !== 'difference' ||
      typeof gap.value !== 'number' ||
      !Number.isFinite(gap.value) ||
      gap.value !== claim.series[0].percent - claim.series[1].percent
    )
      return
    const rates = []
    let company: string | undefined
    for (const [i, metric] of claim.series.entries()) {
      const step = claim.proof[i]
      if (
        step.op !== 'change' ||
        step.value !== metric.percent ||
        metric.label !== query.metrics[i] ||
        !Number.isFinite(metric.percent)
      )
        return
      const links = []
      // The change operator stores [end, start]. Show the earlier report first.
      for (const side of [1, 0]) {
        const field = fields.find((f) => f.finding.id === step.inputs[side])
        if (
          !field ||
          field.finding.hypothetical ||
          field.finding.value !== (side ? metric.start : metric.end) ||
          field.year !== (side ? query.first : query.last) ||
          field.quarter !== query.quarter ||
          field.metric !== metric.label ||
          !field.entity ||
          (company && field.entity !== company) ||
          !field.finding.refs.length
        )
          return
        company = field.entity
        for (const { doc, index } of field.finding.refs) {
          const n = run.cited.findIndex((r) => r.doc === doc && r.index === index)
          if (
            n < 0 ||
            !claim.refs.some((r) => r.doc === doc && r.index === index) ||
            e.state.get(doc) !== 'Available'
          )
            return
          const source = e.byId.get(doc)!
          links.push({
            doc,
            index,
            number: n + 1,
            label:
              field.finding.label +
              ' · ' +
              present(field.finding) +
              ' · ' +
              source.title +
              ' · ' +
              source.entries[index].locator,
          })
        }
      }
      rates.push({ label: metric.label, percent: metric.percent, links })
    }
    rows.push({ claim, company, rates, gap: gap.value })
  }
  const threshold = query.threshold
  const lower = query.comparison === 'lower'
  const marker = threshold && (lower ? -threshold.pp : threshold.pp)
  const operator = threshold && (threshold.operator === 'atLeast' ? (lower ? '≤' : '≥') : lower ? '<' : '>')
  const year = (y: number) => (query.quarter ? 'Q' + query.quarter + ' ' : '') + 'FY' + y
  return {
    rows,
    metrics: query.metrics,
    marker,
    operator,
    period: year(query.first) + ' → ' + year(query.last),
  }
}

export function GrowthComparison({ run }: { run: Run }) {
  const { e, showSource, inspect } = useWork()
  const chart = useMemo(() => comparison(e, run), [e, run])
  const [gapMode, toggle] = useState(false)
  const [open, expand] = useState<string>()
  if (!chart) return <StatementList run={run} />
  const { rows, metrics, period, marker, operator } = chart
  const values = gapMode
    ? rows.map((row) => row.gap)
    : rows.flatMap((row) => row.rates.map((r) => r.percent))
  const cutoff = gapMode ? marker : undefined
  const lo = Math.min(0, ...values, cutoff ?? 0)
  const hi = Math.max(0, ...values, cutoff ?? 0)
  const span = hi - lo || 1
  if (!Number.isFinite(span)) return <StatementList run={run} />
  const position = (value: number) => ((value - lo) / span) * 100 + '%'
  function bar(amount: number) {
    return (
      <i aria-hidden="true">
        <b style={{ left: position(Math.min(0, amount)), width: (Math.abs(amount) / span) * 100 + '%' }} />
        <span className="zero" style={{ left: position(0) }} />
        {cutoff !== undefined && <span className="cutoff" style={{ left: position(cutoff) }} />}
      </i>
    )
  }
  // Missing data is not a zero-width bar. Show every gap before the
  // comparable rows, including surviving citations, without using the
  // earlier view's scale or values. Conflicts still use the full report.
  const missing = run.report?.filter((s) => s.kind === 'gap')
  const other = run.report?.filter((s) => !s.series?.length && s.kind !== 'gap')
  return (
    <>
      {!!missing?.length && (
        <div className="partial-series">
          <StatementList run={{ ...run, report: missing }} />
        </div>
      )}
      <section className="growth" aria-label="Growth comparison">
        <div className="growth-head">
          <h4>{period}</h4>
          <div role="group" aria-label="Compare growth">
            <button aria-pressed={!gapMode} onClick={() => toggle(false)}>
              Rates
            </button>
            <button aria-pressed={gapMode} onClick={() => toggle(true)}>
              Gap
            </button>
          </div>
        </div>
        {gapMode && (
          <p className="gap-key">
            {metrics[0]} growth − {metrics[1]} growth, in percentage points
            {cutoff !== undefined && (
              <span>
                Threshold {operator} {cutoff} pp
              </span>
            )}
          </p>
        )}
        {rows.map(({ company, claim, rates, gap }) => (
          <article key={claim.title} className="claim-calculation growth-group">
            <div className="growth-title">
              <h5>{company}</h5>
              <button
                type="button"
                className="growth-inputs"
                aria-expanded={open === claim.title}
                aria-label={'Inputs for ' + company}
                onClick={() => expand(open === claim.title ? undefined : claim.title)}
              >
                Inputs <ChevronDown />
              </button>
              {claim.root && (
                <button
                  className="text-link"
                  aria-label="Trace calculation"
                  onClick={() => inspect(claim.root!)}
                >
                  <span>
                    Trace<span> calculation</span>
                  </span>{' '}
                  <ArrowUpRight />
                </button>
              )}
            </div>
            {gapMode ? (
              <div className="change-row growth-gap">
                <span>Gap</span>
                {bar(gap)}
                <strong title={gap + ' pp'}>{display(gap)} pp</strong>
              </div>
            ) : (
              rates.map(({ label, percent, links }) => (
                <div className="change-row" key={label}>
                  <span>{label}</span>
                  {bar(percent)}
                  <strong title={percent + '%'}>{display(percent)}%</strong>
                  <div className="growth-links">
                    {links.map(({ doc, index, number, label }) => (
                      <button
                        key={number}
                        title={label}
                        aria-label={'Open reference ' + number + ' · ' + label}
                        onClick={() => showSource(doc, index)}
                      >
                        [{number}]
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
            {open === claim.title && (
              <div className="growth-values">
                <p>{claim.body}</p>
                {gapMode && (
                  <button className="text-link" onClick={() => toggle(false)}>
                    Show cited rates
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
      {!!other?.length && <StatementList run={{ ...run, report: other }} />}
    </>
  )
}
