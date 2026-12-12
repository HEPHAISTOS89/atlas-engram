import type { Op } from '../model.ts'
import { normalize, unique } from '../model.ts'
import { operations } from '../evidence.ts'
import { terms } from '../search.ts'
import { identify, phrase, type Field } from './catalog.ts'

export type Plan = { op?: Op; parts?: string[]; description: string }
export function plan(input: string): Plan {
  const q = normalize(input)
    .replace(/[?.!]+$/, '')
    .replace(/^(?:what is |calculate |find |show )/, '')
    .replace(/^the /, '')
  const ops: [Op, RegExp][] = [
    ['sum', /^(?:sum of )?(.+) (?:plus|\+) (.+)$/],
    ['sum', /^sum of (.+) and (.+)$/],
    ['difference', /^difference between (.+) and (.+)$/],
    ['difference', /^(.+) (?:minus|-) (.+)$/],
    ['ratio', /^ratio of (.+) to (.+)$/],
    ['ratio', /^(.+) (?:divided by|\/) (.+)$/],
    ['share', /^(.+) as (?:a )?percent(?:age)? of (.+)$/],
    ['greater', /^(?:is )?(.+) (?:greater than|>) (.+)$/],
    ['average', /^average of (.+) and (.+)$/],
    ['days', /^(?:how many )?days (?:from|between) (.+) (?:to|and) (.+)$/],
  ]
  for (const [op, re] of ops) {
    const m = q.match(re)
    if (m)
      return {
        op,
        parts: op === 'days' ? [m[2], m[1]] : [m[1], m[2]],
        description: 'Calculate ' + operations[op] + ' only if both labels resolve.',
      }
  }
  const years = q.match(/^(.+?) (?:growth|change) from (?:fy)?(\d{4}) to (?:fy)?(\d{4})$/)
  if (years && Number(years[3]) > Number(years[2]))
    return {
      op: 'change',
      parts: [years[1] + ' ' + years[3], years[1] + ' ' + years[2]],
      description: 'Match both fiscal years and compute growth.',
    }
  return {
    description:
      'Look up ' +
      (terms(q).slice(0, 7).join(', ') || 'the question') +
      '; separate an exact finding from related passages.',
  }
}

// A closed set of qualifiers limits *certification*, not retrieval. In particular
// never silently delete an unknown issuer, geography, unit or restriction.
const grammar = new Set(
  (
    'a an the of in on over from through by during against into per each as with for to between ' +
    'at than across and or vs versus is it was have has had were are be there any did do does can ' +
    'you please find show tell me which that who how about may what happened where whether our we ' +
    'their its this these they record records reported reports report figures figure values ' +
    'observations data fields field measures metric metrics numbers number amount value level ' +
    'levels recorded reporting archive available give state list compare comparing comparison ' +
    'compared rank latest most recent current currently first last past fiscal fy financial ' +
    'annual yearly years year periods period quarter q1 q2 q3 q4 change changes changed changing ' +
    'grew grow grows growing growth increase increases increased increasing rise rises rose ' +
    'rising climbed gain gains gained improve improved drop dropped decrease decreases decreased ' +
    'declined decline declines fell fall fallen shrink shrank surged expand expanded expansion ' +
    'contracted contract difference different spread gap disparity divergence rate rates cagr ' +
    'compound compounded annualized annualised yoy yearover offset absolute annualize relatively ' +
    'relative faster fastest quicker more slower slowest biggest highest least smaller minimum ' +
    'maximum greater greatest largest higher strongest lower lowest less significant ' +
    'significantly materially outpace outpaces outpaced outstripped outstrip outrun beat beaten ' +
    'surpass surpassed exceed exceeding exceeded company companies corporation corporations firm ' +
    'firms organizations organization issuer issuers business businesses one ones them all both ' +
    'why explain explains explanation explanations explainable reason reasons causes cause caused ' +
    'drove drivers driving driven behind management executive executives leadership ceo cfo ' +
    'statement statements say says said stated gave given provide provided according contributed ' +
    'attributed attribute attribution account accounts commentary much many spend spending spent ' +
    'went toward towards allocated allocating expenses investment invested investments ' +
    'expenditure expenditures total totals been still percentage percentages percent % points ' +
    'point pp share ratio divided part fraction proportion calculate subtract minus plus sum ' +
    'together average mean combined conflict conflicts conflicting disagree disagreement ' +
    'disagreements disputed contradictory contradict contradictions contested claims claim ' +
    'teams senior offered boosted boosting expand expanded rapidly most slow rapid quick investment ' +
    'sources source documents document active project projects '
  ).split(' '),
)
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const timeWindow =
  /\b(?:last|past|over|in|previous|preceding)\s+(?:the\s+)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:fiscal\s+)?years?\b/
const verdictScope =
  /\b(conflicts?|conflicting|contradictions?|contradictory|disagree(?:ments?)?|contested|disputed)\b/
const asksConflict = (text: string) => verdictScope.test(phrase(text))

export type Query = {
  entities: string[]
  metrics: string[]
  first?: number
  last?: number
  quarter?: number
  task: 'level' | 'growth' | 'cagr' | 'difference' | 'share' | 'shareChange' | 'ratio' | 'sum' | 'average'
  rank: 'highest' | 'lowest' | undefined
  explain: boolean
  driverOnly: boolean
  executive: boolean
  speaker?: 'ceo' | 'cfo'
  conflict: boolean
  significant: boolean
  positive: boolean
  negative: boolean
  compareMeasures: boolean
  comparison: 'higher' | 'lower' | undefined
  threshold?: { operator: 'atLeast' | 'greater'; pp: number }
  unknown?: string
}
export function parseQuestion(fields: Field[], question: string): Query {
  const clean = phrase(question).replace(
    /\bresearch and development intensity\b/g,
    'research and development as a share of revenue',
  )
  const margin = clean.match(/\b(gross|operating|net(?: profit| income)?) margin\b/)
  const implied = margin && !fields.some((f) => phrase(f.metric) === margin[0])
  const expanded = implied
    ? clean.replace(
        margin[0],
        (margin[1] === 'gross'
          ? 'gross profit'
          : margin[1] === 'operating'
            ? 'operating income'
            : 'net income') + ' as a share of revenue',
      )
    : clean
  const { entities, metrics, rest, firstMention, ambiguous } = identify(fields, expanded)
  const years = unique((rest.match(/\b(?:19|20|21)\d{2}\b/g) || []).map(Number))
  const quarters = unique([...rest.matchAll(/\bq([1234])\b/g)].map((m) => Number(m[1])))
  const rel = rest.match(timeWindow)?.[1]
  const interval = rel ? Number(rel) || words.indexOf(rel) : undefined
  const explain =
    /\b(why|drove|driven|drivers?|driving|explain|explains|explanations?|causes?|caused|reasons?|attribut\w*|executives?|management|ceo|cfo|commentary)\b/.test(
      clean,
    )
  const driverOnly =
    /^(why|explain why|what (?:drove|caused|explains?|drivers?|reasons?|explanations?|did .*?(?:say|attribute|explain|report|give|provide))|how did .*?(?:explain|justify))\b/.test(
      clean,
    )
  const cohort =
    /\b(companies|firms|issuers|organizations|corporations|businesses|which company|which firm|which issuer|what company|what firm|what issuer|across|rank|all)\b/.test(
      clean,
    )
  const conflict = asksConflict(clean)
  const rank = /\b(lowest|minimum|slowest|smallest)\b/.test(rest)
    ? 'lowest'
    : /\b(maximum|highest|greatest|largest|biggest|fastest|strongest|rank)\b/.test(rest)
      ? 'highest'
      : undefined
  const cagr = /\b(cagr|annualized|annualised|compound(?:ed)? annual)\b/.test(clean)
  const rate =
    !!interval ||
    (years.length === 2 && metrics.length === 2 && /\b(compare|compared|comparison)\b/.test(rest)) ||
    /\b(happened|boost\w*|grew|grow(?:ing|th|s)?|faster|fastest|slower|slowest|increas\w+|gains?|rose|rise|rising|change\w*|expand\w*|outpac\w+|outstrip\w*|climbed|surged|improved|declin\w+|decreas\w+|fell|fall|dropped|shrank|yoy|year over year)\b/.test(
      rest,
    )
  const shareAt = expanded.search(
    /\b(?:share|fraction|proportion|percent|percentage) of\b|% of\b|\bhow much of\b/,
  )
  const share = shareAt >= 0
  // "X as a share of Y" and "What share of Y was X?" reverse the slots.
  if (share && firstMention !== undefined && firstMention > shareAt) {
    if (metrics.length === 1 && entities.length === 2) entities.reverse()
    else metrics.reverse()
  }
  const ratio = /\b(ratio|divided by)\b/.test(rest)
  let task: Query['task'] = 'level'
  if (cagr) task = 'cagr'
  else if (share) task = rate || years.length === 2 ? 'shareChange' : 'share'
  else if (ratio) task = 'ratio'
  else if (/\b(sum|plus|combined)\b/.test(rest)) task = 'sum'
  else if (/\b(mean|average)\b/.test(rest)) task = 'average'
  else if (rate) task = 'growth'
  else if (/\b(how much more|how much less|difference|gap|minus|subtract|disparity)\b/.test(rest))
    task = 'difference'
  const thresholdPattern =
    /\b(at least|greater than|more than) (\d+(?:\.\d+)?) (?:percentage points?|pp)\b/i
  const bound = normalize(question).match(thresholdPattern)
  const threshold = bound
    ? {
        operator: bound[1] === 'at least' ? ('atLeast' as const) : ('greater' as const),
        pp: Number(bound[2]),
      }
    : undefined
  const comparison = /\b(slower|lower|less|smaller)\b/.test(rest)
    ? 'lower'
    : /\b(higher|greater|more|quicker|faster|exceed\w*|outpac\w*|surpass\w*|beat|outstrip\w*)\b/.test(rest)
      ? 'higher'
      : undefined
  const wantsCEO = /\bceo\b/.test(clean),
    wantsCFO = /\bcfo\b/.test(clean)
  const candidates = fields.filter(
    (f) =>
      metrics.includes(f.metric) &&
      (!entities.length || entities.includes(f.entity)) &&
      f.quarter === quarters[0],
  )
  const annual = unique(candidates.flatMap((f) => (f.year ? [f.year] : [])))
  const multi = task === 'growth' || task === 'cagr' || task === 'shareChange'
  const latest = annual.length ? Math.max(...annual) : undefined
  const last =
    years.at(-1) ??
    (multi || /\b(latest|last|current|recent)\b/.test(rest) || annual.length === 1 ? latest : undefined)
  const first = years.length === 2 ? years[0] : last && multi ? last - (interval ?? 1) : undefined
  const remaining = bound ? rest.replace(phrase(bound[0]), ' ') : rest
  const unknownWords = remaining
    .replace(timeWindow, ' ')
    .split(' ')
    .filter((t) => t && !grammar.has(t) && !/^(?:19|20|21)\d{2}$/.test(t))
  let unknown: string | undefined
  if (ambiguous) unknown = 'Several indexed names overlap. Use the full entity and field names.'
  else if (wantsCEO && wantsCFO) unknown = 'Please specify one speaker per inquiry.'
  else if (/\b(?:first|last|this|previous) (?:fiscal )?year\b/.test(rest))
    unknown = 'Name the fiscal year, or ask for the latest available year.'
  else if (
    (/\bquarter\b/.test(rest) && !quarters.length) ||
    (quarters.length && /\b(annual|yearly)\b/.test(rest))
  )
    unknown = 'Specify a quarter such as Q1 FY2025, or request annual data separately.'
  else if (/\b(absolute|offset|subtract|minus|plus|sum|combined|mean|average|ratio)\b/.test(rest) && multi)
    unknown = 'Ask separately for an absolute amount and a growth rate.'
  else if (
    /\b(percentage points?|pp)\b/.test(rest) &&
    !threshold &&
    task !== 'shareChange' &&
    metrics.length !== 2
  )
    unknown = 'A percentage-point difference requires two rates.'
  else if (
    (/\b(per year|each year|every year|yearly growth rates|year by year)\b/.test(rest) &&
      first &&
      last &&
      last - first > 1) ||
    ((task === 'average' || task === 'sum') && first && last && last - first > 1)
  )
    unknown =
      'Ask for the change between two annual endpoints, not an aggregation over intermediate periods.'
  else if ((task === 'cagr' && share) || (task === 'shareChange' && metrics.length !== 2))
    unknown = 'A change in share requires a numerator and denominator at two endpoints.'
  else if (threshold && !Number.isFinite(threshold.pp))
    unknown = 'Use a finite threshold in percentage points.'
  else if (threshold && (task === 'shareChange' || !multi || metrics.length !== 2))
    unknown = 'A percentage-point threshold needs two growth rates.'
  else if (
    years.length > 2 ||
    quarters.length > 1 ||
    (quarters.length && !years.length) ||
    (first && last && first >= last)
  )
    unknown =
      'Specify one period or two ascending annual endpoints. For quarterly changes, compare the same quarter year over year.'
  else if (
    interval !== undefined &&
    (!multi || interval < 1 || (years.length > 1 && last! - first! !== interval))
  )
    unknown = 'Use explicit start and end years for this comparison.'
  else if (/\b(?:before|as of|as at|known by|by the end of)\b/.test(clean))
    unknown = 'Set the knowledge cutoff in Time machine, then ask again for the measurement period.'
  else if (unknownWords.length)
    unknown =
      'I cannot safely assign the qualifier “' +
      unique(unknownWords).join(' ').slice(0, 88) +
      '” to a field or entity.'
  else if (metrics.length > 2) unknown = 'Compare no more than two measures at a time.'
  else if (last === undefined && annual.length > 1 && !conflict)
    unknown = 'Several years are available. Specify a fiscal year or ask for the latest one.'
  else if (task === 'level' && first && (cohort || rank || entities.length > 1) && (rank || comparison))
    unknown = 'Use one period for a ranking, or ask for growth between periods.'
  else if (multi && (!first || !last)) unknown = 'Specify two annual endpoints for the growth calculation.'
  else if (metrics.length > 1 && years.length > 1 && !multi)
    unknown = 'Use one year for a two-measure comparison, or ask for the growth of each measure.'
  else if (
    !entities.length &&
    !cohort &&
    !rank &&
    !conflict &&
    unique(candidates.map((f) => f.entity)).length > 1
  )
    unknown = 'Several entities match. Name one, or ask which companies meet the condition.'
  return {
    entities,
    metrics,
    first,
    last,
    quarter: quarters[0],
    task,
    rank,
    explain,
    driverOnly,
    comparison,
    threshold,
    executive: /\b(management|executives?|leadership|ceo|cfo)\b/.test(clean),
    positive: /\b(grew|grow|increased?|rose|rise|expanded|boosted)\b/.test(rest),
    negative: /\b(fell|fall|decreased?|shrank|dropped|declined?)\b/.test(rest),
    compareMeasures:
      metrics.length === 2 &&
      /\b(which|what)\b/.test(rest) &&
      !/\b(than|company|companies|firms?|issuers?|organizations?)\b/.test(rest),
    significant: /\b(significant(?:ly)?|materially)\b/.test(clean),
    conflict,
    speaker: wantsCEO ? 'ceo' : wantsCFO ? 'cfo' : undefined,
    unknown,
  }
}
