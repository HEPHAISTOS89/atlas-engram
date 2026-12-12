// An exposed, deterministic diagnostic battery. The evaluator, not the agents,
// generates expected amounts and reference positions. Each probe has a literal
// version and a paraphrase. Data (including plausible distractions) are
// constructed ahead of ingestion; no labels or answers enter retrieval.
import {
  makeProject,
  key,
  cleared,
  type Project,
  type Source,
  type Scope,
  type Run,
  type Ref,
} from '../engine/model.ts'
import { asSource, parseText } from '../engine/ingest.ts'
import { parseCollection } from '../engine/collection.ts'
import annual from '../../research/transfer.atlas.json' with { type: 'json' }
import quarter from '../../research/quarter.atlas.json' with { type: 'json' }
import { evaluate } from '../engine/evidence.ts'
import { investigate } from '../engine/investigate.ts'
import { challenge, verifyReview } from '../engine/review.ts'

export type Probe = {
  project: Project
  scope: Scope
  question: string
  id: string
  pair: number
  variant: number
  expected: number | 'unknown' | 'conflict'
  gold: string[]
  kind: 'level' | 'growth' | 'temporal' | 'arithmetic' | 'graph' | 'abstain' | 'dispute'
  domain: 'public' | 'synthetic'
}
const base: Scope = { ...cleared(), valid: '2026-06-30', known: '2026-06-30' }
const table = (name: string, input: unknown) => ({
  ...makeProject(name, name),
  docs: parseCollection(JSON.stringify(input)),
})
export const refKey = ({ doc, index }: Ref) => doc + '/' + index
function memo(
  id: string,
  title: string,
  text: string,
  known = '2025-04-01',
  valid = '2025-03-01',
  replaces = '',
): Source {
  return {
    ...asSource(parseText(text), { title, known, valid, owners: '', until: '', replaces }, 'd:' + id),
    origin: 'Synthetic',
  }
}
export function battery(seed = 401, noise = 12) {
  const probes: Probe[] = []
  let state = seed >>> 0
  const draw = (m: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state % m
  }
  const add = (
    project: Project,
    kind: Probe['kind'],
    questions: [string, string],
    expected: Probe['expected'],
    gold: string[],
    scope = base,
  ) => {
    const pair = probes.length / 2
    questions.forEach((question, variant) =>
      probes.push({
        id: project.id + '-' + pair + '-' + variant,
        pair,
        variant,
        project,
        kind,
        question,
        expected,
        gold,
        scope,
        domain: ['annual', 'quarter'].includes(project.id) ? 'public' : 'synthetic',
      }),
    )
  }
  const m = table('annual', annual),
    q = table('quarter', quarter)
  const rows = (...indices: number[]) => indices.map((i) => 'd:collection-1/' + i)
  add(
    m,
    'level',
    ['Merck · Revenue FY2025', 'How much revenue did Merck report in fiscal 2025?'],
    65011000000,
    rows(0),
  )
  add(
    m,
    'level',
    ['Merck · R&D FY2024', 'What did Merck spend on research and development in 2024?'],
    17938000000,
    rows(4),
  )
  add(
    m,
    'growth',
    [
      'Merck revenue growth from 2023 to 2025',
      'How much did sales grow for Merck between FY2023 and FY2025?',
    ],
    100 * (65011 / 60115 - 1),
    rows(2, 0),
  )
  add(
    m,
    'growth',
    [
      'Merck R&D change from 2024 to 2025',
      'How did research spending at Merck change from FY2024 to FY2025?',
    ],
    100 * (15789 / 17938 - 1),
    rows(4, 3),
  )
  add(m, 'abstain', ['Merck revenue in FY2022', 'What did Merck report for sales in 2022?'], 'unknown', [])
  add(
    q,
    'level',
    ['Microsoft · Net income Q1 FY2026', 'What was Microsoft net profit in the first quarter of FY2026?'],
    27747000000,
    rows(4),
  )
  add(
    q,
    'growth',
    [
      'Microsoft revenue growth from Q1 FY2025 to Q1 FY2026',
      'How much did Microsoft sales increase in the first quarter of fiscal 2026?',
    ],
    100 * (77673 / 65585 - 1),
    rows(1, 0),
  )
  add(
    q,
    'abstain',
    ['Microsoft annual revenue in 2026', 'What was Microsoft revenue for the full fiscal year 2026?'],
    'unknown',
    [],
  )
  add(
    q,
    'abstain',
    [
      'Microsoft revenue in Q2 FY2026',
      'How much did Microsoft report in sales in the second quarter of FY2026?',
    ],
    'unknown',
    [],
  )
  const entity =
    ['Mosaic', 'Wisteria', 'Frontier', 'Bridge', 'Norman', 'Harbor', 'Winter'][draw(7)] +
    ' ' +
    ['Press', 'Signal', 'Collective', 'Studio', 'Road', 'Market'][draw(6)]
  const [a, b, c, d] = [143, 417, 830, 930].map((n) => n + draw(72))
  const packet = (y: number, budget: number, requests: number) =>
    memo(
      'note-' + y,
      'Service returns ' + y,
      entity +
        ' · Grant cost FY' +
        y +
        ': ' +
        budget +
        ' USD\n' +
        entity +
        ' · Requests FY' +
        y +
        ': ' +
        requests +
        ' tickets\n' +
        entity +
        ' · Duration FY' +
        y +
        ': ' +
        (100 + draw(91)) +
        ' days',
    )
  const decoys = Array.from({ length: noise }, (_, i) =>
    memo(
      'other-' + i,
      'Service estimates ' + i,
      entity +
        ' Branch ' +
        (i + 1) +
        ' · Grant cost FY2024: ' +
        (draw(900) + 100) +
        ' USD\n' +
        'Planning discussed grant cost and requests at ' +
        entity +
        ' for both 2023 and 2024.',
    ),
  )
  const doc = {
    ...makeProject('unknown-firm', 'Fresh case'),
    docs: [
      ...decoys.slice(0, noise >> 1),
      packet(2023, a, c),
      ...decoys.slice(noise >> 1),
      packet(2024, b, d),
    ],
  }
  add(
    doc,
    'level',
    [entity + ' · Grant cost FY2024', 'What was the grant cost for ' + entity + ' in 2024?'],
    b,
    ['d:note-2024/0'],
  )
  add(
    doc,
    'growth',
    [
      entity + ' grant cost growth from 2023 to 2024',
      'How did grant cost at ' + entity + ' change between 2023 and 2024?',
    ],
    100 * (b / a - 1),
    ['d:note-2023/0', 'd:note-2024/0'],
  )
  add(
    doc,
    'growth',
    [
      entity + ' requests growth from 2023 to 2024',
      'How much did requests grow at ' + entity + ' from FY2023 to FY2024?',
    ],
    100 * (d / c - 1),
    ['d:note-2023/1', 'd:note-2024/1'],
  )
  const costs = [452, 642, 684, 227, 959].map((n) => n + draw(53))
  const [old, now, shipping, ops, credit] = costs
  const changes: Project = {
    ...makeProject('revisions', 'Climbing archive'),
    docs: [
      memo('base', 'Planning note', 'Design cost: ' + old + ' USD\nSetup cost: ' + ops + ' USD'),
      memo(
        'reissue',
        'Restatement',
        'Design cost: ' + now + ' USD\nSetup cost: ' + ops + ' USD',
        '2025-09-02',
        '2025-03-01',
        'd:base',
      ),
      memo('log', 'Travel ledger', 'Delivery: ' + shipping + ' USD\nTravel credit: ' + credit + ' USD'),
      memo('event', 'First reading', 'Audit length: 164 minutes'),
      memo('other', 'Second reading', 'Audit length: 176 minutes', '2025-10-01'),
      { ...memo('backdated', 'School note', 'Fee: 920 USD'), ingested: '2026-01-20T17:15:03.000Z' },
    ],
    rules: [
      {
        id: 'r:core',
        label: 'Production cost',
        op: 'sum',
        inputs: [key('Setup cost'), key('Design cost')],
      },
      { id: 'r:all', label: 'Delivered cost', op: 'sum', inputs: ['r:core', key('Delivery')] },
      {
        id: 'r:due',
        label: 'Amount outstanding',
        op: 'difference',
        inputs: ['r:all', key('Travel credit')],
      },
    ],
  }
  const early = { ...base, known: '2025-08-31' }
  add(changes, 'temporal', ['Design cost', 'What is the design cost?'], old, ['d:base/0'], early)
  add(changes, 'temporal', ['Design cost', 'What was the design cost?'], now, ['d:reissue/0'])
  add(changes, 'temporal', ['Audit length', 'What is the audit length?'], 164, ['d:event/0'], early)
  add(
    changes,
    'arithmetic',
    ['Delivery minus design cost', 'Difference between delivery and design cost'],
    shipping - now,
    ['d:log/0', 'd:reissue/0'],
  )
  add(
    changes,
    'graph',
    ['Amount outstanding', 'What supports Amount outstanding?'],
    now + ops + shipping - credit,
    ['d:log/0', 'd:log/1', 'd:reissue/0', 'd:reissue/1'],
  )
  add(
    changes,
    'graph',
    ['Amount outstanding', 'Trace Amount outstanding'],
    old + ops + shipping - credit,
    ['d:log/0', 'd:log/1', 'd:base/0', 'd:base/1'],
    early,
  )
  add(changes, 'dispute', ['Audit length', 'What is the audit length?'], 'conflict', [
    'd:event/0',
    'd:other/0',
  ])
  add(changes, 'abstain', ['Fee', 'What is the fee?'], 'unknown', [], { ...base, recorded: '2025-12-31' })
  add(changes, 'abstain', ['Amount outstanding', 'What is Amount outstanding?'], 'unknown', [], {
    ...base,
    excluded: ['d:log'],
  })
  add(changes, 'abstain', ['Design cost', 'What is the design cost?'], 'unknown', [], {
    ...base,
    valid: '2025-01-01',
  })
  return probes
}
// Require *one* unambiguous numeric result. Names and fiscal years in
// citations are not answers; two asserted values are not a correct single.
export function agrees(probe: Probe, text: string) {
  const target = probe.expected
  const clean = text
    .trim()
    .replace(/[,\s](?=\d{3}(?!\d))/g, '')
    .replace(/−/g, '-')
  if (target === 'unknown')
    return /^(?:unknown|no answer|unanswerable|insufficient evidence)[.!]?$/i.test(clean)
  if (target === 'conflict') return /^(?:conflict|in dispute|contradiction)[.!]?$/i.test(clean)
  const tokens = [...clean.matchAll(/(-?\d+(?:\.\d+)?)\s*(million|billion|thousand|[bmk](?!\w))?/gi)]
  const xs = tokens.map(
    (m) => Number(m[1]) * (m[2] ? { m: 1e6, b: 1e9, k: 1e3, t: 1e3 }[m[2][0].toLowerCase()] || 1 : 1),
  )
  return xs.length === 1 && Math.abs(xs[0] - target) < 0.000051
}
export function score(item: Probe, run: Run) {
  const gold = new Set(item.gold)
  const seen = new Set(run.cited.map(refKey))
  const valid = evaluate(item.project, item.scope)
  const status = run.status
  const right =
    typeof item.expected === 'number'
      ? (status === 'Derived' || status === 'Reported') &&
        agrees(
          item,
          run.answer
            .split(': ')
            .at(-1)!
            .split(' — ')
            .at(-1)!
            .replace(/FY\s?\d{4}/gi, ''),
        )
      : item.expected === 'unknown'
        ? status === 'Unknown'
        : status === 'Conflict'
  const matched = [...gold].filter((id) => seen.has(id)).length
  const grounded = run.cited.every(
    (r) => valid.state.get(r.doc) === 'Available' && !!valid.byId.get(r.doc)?.entries[r.index].quote,
  )
  const leaks = run.cited.filter((r) => valid.state.get(r.doc) !== 'Available').length
  const assertion = status === 'Reported' || status === 'Derived' || status === 'Conflict'
  const complete =
    right && grounded && (item.expected === 'unknown' || (matched === gold.size && seen.size === gold.size))
  return {
    right,
    assertion,
    complete,
    matched,
    leaks,
    grounded,
    total: seen.size,
    unsupported: assertion && !complete,
  }
}
export function check(item: Probe) {
  const run = investigate(item.project, item.scope, item.question)
  const checked = (['withdrawal', 'chronology'] as const).every((kind) => {
    const brief = { project: item.project, run, kind }
    return verifyReview(brief, challenge(brief))
  })
  return { ...score(item, run), checked, answer: run.answer, status: run.status }
}
