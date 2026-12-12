import { compute, present, operations } from '../evidence.ts'
import { unique, type Evaluation, type Finding, type Op, type Statement } from '../model.ts'
import { line, trace, unavailable, conflicts, type Draft, type Stage } from './results.ts'
import type { Field } from './catalog.ts'
import type { Query } from './request.ts'

type Cell = { label: string; nodes: Finding[] }
type Row = { entity: string; cells: Cell[] }
type Table = {
  entities: string[]
  rows: Row[]
  missing: string[]
  contested: Finding[]
  aliasCollisions: string[]
}
const period = (q: Query, y?: number) => (q.quarter ? 'Q' + q.quarter + ' ' : '') + (y ? 'FY' + y : '')
const name = (issuer: string, metric: string, period: string) =>
  [issuer, [metric, period].filter(Boolean).join(' ')].filter(Boolean).join(' · ')

function select(fields: Field[], q: Query): Table {
  const relevant = fields.filter((f) => q.metrics.includes(f.metric) && f.quarter === q.quarter)
  const entities = q.entities.length ? q.entities : unique(relevant.map((f) => f.entity)).sort()
  const years = q.first ? [q.first, q.last] : [q.last]
  const missing: string[] = [],
    contested: Finding[] = [],
    aliasCollisions: string[] = []
  const rows = entities.slice(0, 8).map((entity) => {
    const cells = q.metrics.flatMap((metric) =>
      years.map((year) => {
        const label = name(entity, metric, period(q, year))
        const nodes = relevant
          .filter((f) => f.entity === entity && f.metric === metric && f.year === year)
          .map((f) => f.finding)
        if (!nodes.length) missing.push(label)
        if (nodes.length > 1) aliasCollisions.push(label)
        contested.push(...nodes.filter((n) => n.status === 'Conflict'))
        return { nodes, label }
      }),
    )
    return { entity, cells }
  })
  return { entities, rows, missing, contested, aliasCollisions }
}

const calc = (op: Op, inputs: Finding[]) =>
  compute({ id: 'analysis:' + op, op, label: 'Result', inputs: inputs.map((n) => n.id) }, inputs)
const numeric = (n: Finding): n is Finding & { value: number } =>
  typeof n.value === 'number' && Number.isFinite(n.value)
const percent = (value: number) => present({ value, unit: '%' })
type Outcome = { item: Statement; result?: number; leader?: string; unit?: string }
function contrast(a: number, b: number, leader?: string) {
  return leader
    ? leader + ' had the higher rate by ' + present({ value: Math.abs(a - b), unit: 'pp' }) + '.'
    : 'The two rates were equal.'
}
function evaluateRow(e: Evaluation, q: Query, row: Row): Outcome {
  const title =
    [row.entity, [period(q, q.first), period(q, q.last)].filter(Boolean).join(' → ')]
      .filter(Boolean)
      .join(' · ') || q.metrics.join(' / ')
  const nodes = row.cells.flatMap((x) => x.nodes)
  const refs = trace(
    e,
    nodes.map((n) => n.id),
  )
  const issue = (why: string, kind: 'gap' | 'conflict' = 'gap') => ({ item: line(kind, title, why, refs) })
  if (nodes.some((n) => n.status === 'Conflict'))
    return issue('The inputs disagree. No calculation.', 'conflict')
  const aliases = row.cells.filter((c) => c.nodes.length > 1)
  if (aliases.length)
    return issue('Several fields match ' + aliases.map((c) => c.label).join(', ') + '. Use exact labels.')
  const gaps = row.cells.filter((c) => !c.nodes.length)
  if (gaps.length) return issue('Missing: ' + gaps.map((c) => c.label).join('; ') + '.')
  if (q.task === 'shareChange') {
    const start = calc('share', [nodes[0], nodes[2]]),
      end = calc('share', [nodes[1], nodes[3]])
    if (!numeric(start)) return issue(start.reason)
    if (!numeric(end)) return issue(end.reason)
    const result = end.value - start.value
    if (!Number.isFinite(result)) return issue('The change in share exceeds numeric limits.')
    const text =
      q.metrics[0] +
      ' as a share of ' +
      q.metrics[1] +
      ': ' +
      present(start) +
      ' → ' +
      present(end) +
      ' (' +
      present({ value: result, unit: 'pp' }) +
      ').'
    return {
      item: {
        ...line('calculation', title, text, refs),
        proof: [
          {
            op: 'share',
            value: start.value,
            label: nodes[0].label + ' share',
            inputs: [nodes[0].id, nodes[2].id],
          },
          {
            op: 'share',
            value: end.value,
            label: nodes[1].label + ' share',
            inputs: [nodes[1].id, nodes[3].id],
          },
          { op: 'difference', value: result, label: title + ' · Share change', inputs: [1, 0] },
        ],
      },
      result,
      unit: 'pp',
    }
  }
  if (q.task === 'growth' || q.task === 'cagr') {
    const series: NonNullable<Statement['series']> = [],
      details: string[] = []
    for (let i = 0; i < q.metrics.length; i++) {
      const [base, last] = nodes.slice(2 * i, 2 * i + 2)
      const growth = calc('change', [last, base])
      if (!numeric(growth) || !numeric(last) || !numeric(base))
        return issue(q.metrics[i] + ': ' + growth.reason)
      if (q.task === 'cagr' && last.value < 0)
        return issue('A negative endpoint cannot support geometric growth.')
      const rate =
        q.task === 'growth'
          ? growth.value
          : 100 * Math.expm1(Math.log(last.value / base.value) / (q.last! - q.first!))
      if (!Number.isFinite(rate)) return issue('The growth rate exceeds numeric limits.')
      series.push({ label: q.metrics[i], start: base.value, end: last.value, percent: rate })
      details.push(
        q.metrics[i] +
          ': ' +
          present(base) +
          ' → ' +
          present(last) +
          ' (' +
          percent(rate) +
          (q.task === 'cagr' ? ' CAGR' : '') +
          ').',
      )
    }
    const proof: Statement['proof'] =
      q.task === 'growth'
        ? series.map((metric, j) => ({
            op: 'change',
            value: metric.percent,
            label: title + ' · ' + metric.label + ' growth',
            inputs: [nodes[j * 2 + 1].id, nodes[j * 2].id],
          }))
        : undefined
    if (proof?.length === 2)
      proof.push({
        op: 'difference',
        value: series[0].percent - series[1].percent,
        label: title + ' · ' + series[0].label + ' less ' + series[1].label + ' growth',
        inputs: [0, 1],
      })
    const [a, b] = series.map((m) => m.percent)
    const diff = a - b
    // No threshold is implied by "significant"; compare the full-precision rates.
    const tie = Math.abs(diff) <= Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)) * 4
    const leader = b == null || tie ? undefined : q.metrics[diff > 0 ? 0 : 1]
    if (b != null) details.push(contrast(a, b, leader))
    return {
      item: {
        ...line('calculation', title, details.join(' '), refs),
        series,
        proof,
        annualizedYears: q.task === 'cagr' ? q.last! - q.first! : undefined,
      },
      leader,
      result: b == null ? a : tie ? 0 : diff,
      unit: b == null ? '%' : 'pp',
    }
  }
  if (q.task === 'level') {
    let body = nodes.map((n) => n.label + ': ' + present(n)).join('; ') + '.'
    if ((q.rank || q.comparison) && nodes.length === 2 && nodes.every(numeric)) {
      const gap = calc('difference', nodes)
      if (!numeric(gap)) return issue(gap.reason)
      body +=
        ' ' +
        (gap.value === 0
          ? 'Both amounts are equal.'
          : (gap.value > 0 ? nodes[0] : nodes[1]).label + ' is higher.')
    }
    return {
      item: line('fact', title, body, refs),
      result: nodes.length === 1 && numeric(nodes[0]) ? nodes[0].value : undefined,
      unit: nodes[0]?.unit,
    }
  }
  if (nodes.length !== 2) return issue('A ' + q.task + ' requires two compatible observations.')
  const [a, b] = q.first ? [nodes[1], nodes[0]] : nodes
  const total = calc(q.task, [a, b])
  if (!numeric(total)) return issue(total.reason)
  const formula =
    q.task === 'share'
      ? a.label + ' as a share of ' + b.label
      : (q.task === 'sum'
          ? 'Sum'
          : q.task === 'difference'
            ? 'Difference'
            : q.task === 'average'
              ? 'Average'
              : 'Ratio') +
        ' (' +
        a.label +
        ', ' +
        b.label +
        ')'
  return {
    item: {
      ...line('calculation', title, formula + ': ' + present(total) + '.', refs),
      proof: [{ op: q.task, value: total.value, label: title + ' · ' + formula, inputs: [a.id, b.id] }],
    },
    result: total.value,
    unit: total.unit,
  }
}

export function compare(
  e: Evaluation,
  fields: Field[],
  q: Query,
  stage: Stage,
): Draft & { subjects?: string[] } {
  const table = stage(
    'Coverage',
    () => select(fields, q),
    (t) => {
      const open = t.missing.length + t.aliasCollisions.length + t.contested.length
      return (
        t.entities.length +
        ' entities · ' +
        q.metrics.join(', ') +
        ' · ' +
        (open ? open + ' missing or contested inputs.' : 'all requested cells filled.')
      )
    },
  )
  if (table.entities.length > 8)
    return unavailable(
      'More than eight entities match. Name a smaller comparison group so that every input can be cited.',
    )
  if (!table.rows.length) return unavailable('There is no matching measurement for the requested period.')
  // A comparative adjective needs another value. Never promote a lone
  // observation to "highest" or "faster" because peers are missing.
  const temporalPair = q.task === 'level' && !!q.first
  const metricPair = q.metrics.length === 2 && ['growth', 'cagr', 'level'].includes(q.task)
  if ((q.rank || q.comparison) && !metricPair && !temporalPair && table.entities.length < 2)
    return unavailable('A comparison needs a second period, measure or entity.')
  const inputs = table.rows.flatMap((r) => r.cells.flatMap((c) => c.nodes))
  const selected = unique(inputs.map((n) => n.id))
  // A binary operator can also relate two explicitly named entities instead
  // of two metrics of one entity. Keep the direction from the question.
  const paired =
    q.entities.length === 2 &&
    q.metrics.length === 1 &&
    !q.first &&
    ['share', 'ratio', 'difference', 'average', 'sum'].includes(q.task)
  const rows = paired
    ? [{ entity: q.entities.join(' / '), cells: table.rows.flatMap((r) => r.cells) }]
    : table.rows
  const results = stage(
    'Analyst',
    () => rows.map((r) => evaluateRow(e, q, r)),
    (rows) =>
      rows.filter((x) => x.item.kind === 'calculation' || x.item.kind === 'fact').length +
      ' of ' +
      rows.length +
      ' comparisons resolved. No interpolation or currency conversion.',
  )
  const report = results.map((r) => r.item)
  if (table.contested.length) {
    const disputes = stage(
      'Reconciliation',
      () => conflicts(e, table.contested),
      (c) => c.length + ' conflicts remain after applying the revision and disclosure policy.',
    )
    report.push(...disputes)
  }
  const complete = results.flatMap(({ item, leader, result, unit }, i) =>
    item.kind === 'calculation' || item.kind === 'fact'
      ? [{ item, leader, result, unit, name: rows[i].entity }]
      : [],
  )
  const rate = q.task === 'growth' || q.task === 'cagr'
  const formula =
    q.task === 'shareChange'
      ? 'End share (%) − start share (%)'
      : q.task === 'growth'
        ? 'Growth = (end − start) ÷ start × 100'
        : q.task === 'cagr'
          ? '((end ÷ start) ^ (1 ÷ years) − 1) × 100'
          : q.task === 'level'
            ? undefined
            : operations[q.task]
  if (!complete.length) {
    return {
      status: table.contested.length ? 'Conflict' : 'Unknown',
      answer: report[0].body,
      selected,
      report,
    }
  }
  const single = complete.length === 1 && results.length === 1
  const partial = complete.length !== results.length
  const first = complete[0]
  let subjects = complete.map((x) => x.name)
  const summarize = ({ item, leader }: typeof first) => {
    if (!item.series) return item.body
    const rates = item.series.map((m) => m.label + ' ' + percent(m.percent)).join(' vs. ')
    const lead =
      item.series.length > 1 ? contrast(item.series[0].percent, item.series[1].percent, leader) : ''
    return item.title + ' — ' + rates + (q.task === 'cagr' ? ' CAGR' : '') + '.' + (lead ? ' ' + lead : '')
  }
  let answer = single ? summarize(first) : complete.map(summarize).join(' ')
  if ((!single || q.threshold) && rate && q.metrics.length === 2) {
    const lower = q.comparison === 'lower'
    const threshold = q.threshold
    const qualifies = (diff: number) => {
      const margin = lower ? -diff : diff
      if (!threshold) return margin > 0
      const boundary = threshold.pp
      const tied =
        Math.abs(margin - boundary) <= Number.EPSILON * Math.max(1, Math.abs(margin), boundary) * 16
      return tied ? threshold.operator === 'atLeast' : margin > boundary
    }
    subjects = complete
      .filter((x) => qualifies(x.result!) && (!q.positive || x.item.series![0].percent > 0))
      .map((x) => x.name)
    const faster = subjects.map((s) => s || 'Unattributed series')
    const criterion = threshold
      ? ' by ' + (threshold.operator === 'atLeast' ? 'at least ' : 'more than ') + threshold.pp + ' pp'
      : ''
    const directional = q.positive && complete.some((x) => x.item.series![0].percent <= 0)
    answer =
      q.metrics[0] +
      ' growth ' +
      (directional ? 'was positive and ' : '') +
      (lower ? 'trailed' : 'exceeded') +
      ' ' +
      (q.metrics[1] === 'Revenue' ? 'revenue' : q.metrics[1]) +
      ' growth' +
      criterion +
      ' in ' +
      faster.length +
      ' of ' +
      complete.length +
      ' comparable series' +
      (faster.length ? ': ' + faster.join(', ') : '') +
      '.'
  }
  if (q.task === 'shareChange' && !single) {
    const higher = complete.filter((x) => x.result! > 0)
    subjects = higher.map((x) => x.name)
    answer =
      'The share rose in ' +
      higher.length +
      ' of ' +
      complete.length +
      ' comparable series' +
      (higher.length ? ': ' + subjects.join(', ') : '') +
      '.'
  }
  const ranking =
    q.rank ||
    ((q.metrics.length === 1 || q.task === 'share' || q.task === 'ratio') && q.comparison
      ? q.comparison === 'higher'
        ? 'highest'
        : 'lowest'
      : undefined)
  if (ranking && complete.length === 1 && partial && !metricPair && !temporalPair)
    return {
      status: 'Unknown',
      answer: 'Only one comparable series remains; no ranking is supported.',
      report,
      selected,
    }
  if (ranking && complete.length > 1 && (!rate || q.metrics.length === 1)) {
    if (unique(complete.map((x) => x.unit)).length === 1 && complete.every((x) => x.result !== undefined)) {
      const sign = ranking === 'highest' ? 1 : -1
      const ordered = complete.toSorted((a, b) => sign * (b.result! - a.result!))
      const target = ordered[0].result!
      subjects = complete.filter((x) => x.result === target).map((x) => x.name)
      const leaders = subjects.map((x) => x || 'Unattributed series')
      answer =
        (ranking === 'highest' ? 'Highest' : 'Lowest') +
        ' among comparable series: ' +
        leaders.join(', ') +
        ' (' +
        present({ value: target, unit: complete[0].unit }) +
        ').'
      const orderedText = ordered
        .map((x) => [x.name, present({ value: x.result!, unit: x.unit })].filter(Boolean).join(': '))
        .join('; ')
      report.push(line('inference', 'Comparison', orderedText + '.', trace(e, selected)))
    } else {
      return {
        status: 'Unknown',
        answer: 'These records cannot be ranked on a common numeric scale.',
        report,
        selected,
      }
    }
  }
  if (partial)
    answer +=
      ' ' + (results.length - complete.length) + ' incomplete or disputed; no conclusion for those series.'
  if (q.significant && !q.threshold)
    answer += ' This compares rates only; significance requires a defined threshold or statistical test.'
  return {
    status: q.task === 'level' && !ranking && !q.comparison ? 'Reported' : 'Derived',
    answer,
    selected,
    report,
    formula,
    subjects,
  }
}
