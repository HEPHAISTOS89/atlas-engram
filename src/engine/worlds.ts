import apple from '../../research/apple.json' with { type: 'json' }
import { key, makeProject } from './model.ts'
import type { Op, Project, Rule, Source } from './model.ts'

type Row = [string, number | string, string?, string?]
const owners = ['Mira Chen', 'Leah Park', 'Jon Bell', 'Otis Ward', 'Neeva Roy', 'Ada Ruiz']
function source(
  id: string,
  title: string,
  valid: string,
  known: string,
  custody: number[],
  rows: Row[],
  description: string,
  extra: Partial<Source> = {},
): Source {
  const entries = rows.map(([label, value, unit, locator], i) => ({
    label,
    value,
    unit,
    quote:
      label +
      ': ' +
      (typeof value === 'number' ? value.toLocaleString('en-US') : value) +
      (unit ? ' ' + unit : ''),
    locator: locator || 'Entry ' + (i + 1),
  }))
  return {
    id: 'd:' + id,
    title,
    valid,
    known,
    owners: custody.map((i) => owners[i]),
    origin: 'Synthetic',
    format: 'Record',
    entries,
    text: description + '\n\n' + entries.map((e) => e.quote).join('\n'),
    ...extra,
  }
}
function rule(id: string, label: string, op: Op, inputs: string[], opts: Partial<Rule> = {}): Rule {
  return {
    id: 'r:' + id,
    label,
    op,
    inputLabels: inputs,
    inputs: inputs.map((x) => (x.startsWith('r:') ? x : key(x))),
    ...opts,
  }
}
function base(
  id: string,
  title: string,
  domain: string,
  question: string,
  description: string,
  tips: string[],
  docs: Source[],
  rules: Rule[],
): Project {
  return {
    ...makeProject(id, title, question),
    domain,
    focus: 'r:root',
    origin: docs[0].origin,
    description,
    tips,
    docs,
    rules,
  }
}

function finance() {
  const docs = apple.map((y, i) => {
    const fy = 'FY' + y.fiscalYear
    return source(
      String(y.fiscalYear),
      'Apple 10-K · ' + fy,
      y.end,
      y.filed,
      [[0, 1], [2], [3, 2], [3], [1, 4], [4, 0], [1]][i],
      [
        ['Revenue ' + fy, y.revenue, 'USD', 'RevenueFromContractWithCustomerExcludingAssessedTax'],
        ['R&D ' + fy, y.rd, 'USD', 'ResearchAndDevelopmentExpense'],
        ['Net income ' + fy, y.netIncome, 'USD', 'NetIncomeLoss'],
        ['Operating income ' + fy, y.operatingIncome, 'USD', 'OperatingIncomeLoss'],
        ['Gross profit ' + fy, y.grossProfit, 'USD', 'GrossProfit'],
      ],
      'Apple Inc. • US GAAP • ' +
        y.accession +
        '\nFiscal period: ' +
        y.start +
        ' to ' +
        y.end +
        '\nAnnual figures in whole US dollars.',
      {
        origin: 'Public',
        format: 'XBRL',
        url: y.url,
        note: 'Normalized fields from SEC EDGAR Companyfacts, not verbatim prose. Custodians are fictional.',
      },
    )
  })
  const question = 'Did R&D grow faster than revenue in FY2026?'
  const formulas: Rule[] = []
  for (const { fiscalYear: y } of apple) {
    const year = ' FY' + y
    formulas.push(
      rule('margin' + y, 'Gross margin' + year, 'share', ['Gross profit' + year, 'Revenue' + year]),
    )
    if (y > 2020) {
      formulas.push(
        rule('rd' + y, 'R&D growth' + year, 'change', ['R&D' + year, 'R&D FY' + (y - 1)]),
        rule('rev' + y, 'Revenue growth' + year, 'change', ['Revenue' + year, 'Revenue FY' + (y - 1)]),
      )
    }
  }
  return base(
    'finance',
    'Apple’s R&D bet',
    'Corporate finance',
    question,
    'Compare spending with sales across seven Apple fiscal years. Report dates and filing dates are separate.',
    ['R&D growth FY2026', 'Revenue growth from 2020 to 2026', 'Gross margin FY2024'],
    docs,
    [
      ...formulas,
      rule('spread', 'Growth gap FY2026', 'difference', ['r:rd2026', 'r:rev2026'], {
        note: 'R&D growth less revenue growth, in percentage points.',
      }),
      rule('root', 'R&D vs. sales', 'greater', ['r:rd2026', 'r:rev2026'], {
        question,
        yes: 'R&D grew faster than sales from FY2025 to FY2026.',
        no: 'R&D did not outpace sales growth.',
        note: 'Year-over-year rates, not absolute dollar changes. This test says nothing about returns on research.',
      }),
    ],
  )
}

function lab() {
  const docs = [
    source(
      'plan',
      'Protocol A17',
      '2025-02-04',
      '2025-02-04',
      [0, 3],
      [
        ['Required gain', 10, '%'],
        ['Target temperature', 25, '°C'],
        ['Repeat count', 2, 'trials'],
      ],
      'Compare the average output of two coated panels against a reference panel. A mean gain of at least ten percent clears the output gate. Thermal consistency is assessed separately.',
    ),
    source(
      'reference',
      'Reference cell',
      '2025-03-08',
      '2025-03-10',
      [0],
      [
        ['Reference power', 100, 'W'],
        ['Reference lot', 'S-19'],
      ],
      'The uncoated cell was measured before fitting either candidate to the rack.',
    ),
    source(
      'trialA',
      'Rack 01 · series A',
      '2025-03-15',
      '2025-03-16',
      [1, 2],
      [
        ['Power A', 108, 'W'],
        ['Film A', 'Aurora'],
        ['Chamber temperature', 25, '°C'],
      ],
      'Coating trial A. Readout copied directly from the power meter to the bench log.',
    ),
    source(
      'trialB',
      'Rack 02 · first pass',
      '2025-03-20',
      '2025-03-21',
      [2],
      [
        ['Power B', 109, 'W'],
        ['Film B', 'Aurora'],
      ],
      'Provisional result. Instrument calibration is pending review.',
    ),
    source(
      'thermal',
      'Thermal logger',
      '2025-03-15',
      '2025-03-24',
      [3],
      [
        ['Chamber temperature', 27, '°C'],
        ['Sensor position', 'Rear wall'],
      ],
      'The auxiliary sensor disagrees with the temperature entered by the bench operator for trial A.',
    ),
    source(
      'cal',
      'Calibration report',
      '2025-03-20',
      '2025-04-03',
      [2],
      [
        ['Power B', 116, 'W'],
        ['Film B', 'Aurora'],
        ['Offset correction', 7, 'W'],
      ],
      'Readings from rack 02 were low. The adjusted entry replaces the preliminary sheet for the original measurement date.',
      { replaces: 'd:trialB' },
    ),
    source(
      'witness',
      'Witness copy',
      '2025-03-15',
      '2025-04-07',
      [4],
      [
        ['Power A', 108, 'W'],
        ['Witness code', 'W-12'],
      ],
      'A second reader archived a copy of the trial A result. This is not an independent measurement.',
    ),
  ]
  const question = 'Did the coated panels clear the output target?'
  return base(
    'lab',
    'The Aurora trials',
    'Scientific lab',
    question,
    'A correction changes a solar coating test. Rewind to March 21, then follow the revised reading.',
    ['Power B', 'Chamber temperature', 'Thermal clearance'],
    docs,
    [
      rule('mean', 'Mean output', 'average', ['Power A', 'Power B']),
      rule('lift', 'Output gain', 'change', ['r:mean', 'Reference power']),
      rule('temp', 'Temperature on target', 'equal', ['Chamber temperature', 'Target temperature']),
      rule('thermal', 'Thermal clearance', 'all', ['r:temp', 'Sensor cross-check'], {
        note: 'Requires an independent sensor cross-check.',
      }),
      rule('root', 'Output gate', 'atLeast', ['r:lift', 'Required gain'], {
        question,
        yes: 'The measured output clears the required gain.',
        no: 'The recorded gain falls short of the target.',
        note: 'This tests output only. Check the temperature records separately for thermal clearance.',
      }),
    ],
  )
}

function software() {
  const rows: [string, string, string, string, string, string, number[]][] = [
    [
      '22.6.0',
      '2024-08-06',
      '92439fc160',
      '53725',
      'Flag introduced',
      'Experimental stripping arrived behind a switch for erasable TypeScript annotations.',
      [0, 2],
    ],
    [
      '22.7.0',
      '2024-08-22',
      '240d9296c1',
      '54283',
      'Transform introduced',
      'A separate experimental switch added transformation for syntax such as enums.',
      [1],
    ],
    [
      '23.6.0',
      '2025-01-07',
      '8d1f5df313',
      '56350',
      'Default on Current',
      'The Current line turned on type stripping by default.',
      [2],
    ],
    [
      '22.18.0',
      '2025-07-31',
      '8d1f5df313',
      '56350',
      'Default on Jod',
      'The Node 22 LTS line enabled stripping by default; the feature was still experimental.',
      [3, 1],
    ],
    [
      '25.2.0',
      '2025-11-11',
      '727560a96d',
      '60600',
      'Stable on Current',
      'The Node 25 line marked stripping as stable.',
      [1, 3],
    ],
    [
      '24.12.0',
      '2025-12-10',
      '8987159234',
      '60600',
      'Stable on Krypton',
      'The same change reached the Node 24 LTS line under a different commit.',
      [4],
    ],
    [
      '26.0.0',
      '2026-05-05',
      '89f4b6cddb',
      '61803',
      'Transform removed',
      'The experimental transform switch was removed. That is distinct from type stripping.',
      [2, 4],
    ],
  ]
  const docs = rows.map(([version, date, commit, pr, label, note, owners]) =>
    source(
      version,
      'Node.js ' + version,
      date,
      date,
      owners,
      [
        [label, date, '', 'Release date'],
        ['Commit ' + version, commit, '', 'nodejs/node'],
        ['Pull request ' + version, '#' + pr, '', 'nodejs/node'],
        ['TypeScript ' + version, note, '', 'Release summary'],
      ],
      'nodejs/node · v' + version,
      {
        origin: 'Public',
        format: 'Release',
        url: 'https://nodejs.org/en/blog/release/v' + version,
        note: 'Abridged release metadata and paraphrased notes. Dates are releases, not merge dates. Custodians are fictional.',
      },
    ),
  )
  const question = 'How long did type stripping take to reach stable LTS?'
  return base(
    'software',
    'TypeScript in Node.js',
    'Repository history',
    question,
    'Trace a runtime change from the first experimental flag to stable LTS through release notes and commits.',
    ['TypeScript 22.6.0', 'LTS backport lag', 'Same pull request'],
    docs,
    [
      rule('unflag', 'Time to default', 'days', ['Default on Current', 'Flag introduced']),
      rule('current', 'Default to stable', 'days', ['Stable on Current', 'Default on Current']),
      rule('pre', 'Current release path', 'sum', ['r:unflag', 'r:current']),
      rule('lag', 'LTS backport lag', 'days', ['Stable on Krypton', 'Stable on Current']),
      rule('same', 'Same pull request', 'equal', ['Pull request 25.2.0', 'Pull request 24.12.0'], {
        yes: 'Both releases list PR #60600.',
      }),
      rule('lifetime', 'Transform flag lifetime', 'days', ['Transform removed', 'Transform introduced']),
      rule('root', 'Time to stable LTS', 'sum', ['r:pre', 'r:lag'], {
        question,
        note: 'Calendar days from Node 22.6.0 to 24.12.0, via the Current releases. Type stripping is distinct from type checking.',
      }),
    ],
  )
}

function university() {
  const docs = [
    source(
      'award',
      'Meridian award',
      '2025-06-01',
      '2025-06-04',
      [5],
      [
        ['Grant ceiling', 24000, 'USD'],
        ['Student minimum', 32, 'places'],
      ],
      'The summer studio qualifies if the total budget fits the award and there are places for at least 32 students.',
    ),
    source(
      'staff',
      'Teaching plan',
      '2025-06-10',
      '2025-06-12',
      [0, 4],
      [
        ['Teaching cost', 14500, 'USD'],
        ['Instructors', 3, 'people'],
      ],
      'Approved teaching hours including studio supervision.',
    ),
    source(
      'tools',
      'Supply quote',
      '2025-06-17',
      '2025-06-21',
      [1],
      [
        ['Materials', 6100, 'USD'],
        ['Supplier', 'Folio Works'],
      ],
      'Includes reusable kits and consumables for both cohorts.',
    ),
    source(
      'travel',
      'Transit quote',
      '2025-06-17',
      '2025-06-26',
      [1, 2],
      [['Transit', 3900, 'USD']],
      'Initial shuttle and site access estimate.',
    ),
    source(
      'hall',
      'Room booking',
      '2025-07-01',
      '2025-06-28',
      [2, 4],
      [
        ['North hall', 18, 'places'],
        ['West hall', 16, 'places'],
        ['Orientation', '2025-07-10'],
      ],
      'Bookings are effective from July 1. The entry predates the use of the rooms.',
    ),
    source(
      'notice',
      'Welcome bulletin',
      '2025-07-01',
      '2025-07-02',
      [3],
      [
        ['Orientation', '2025-07-11'],
        ['Welcome desk', 'West hall'],
      ],
      'The bulletin lists a different orientation date from the signed room booking.',
    ),
    source(
      'newtravel',
      'Transit amendment',
      '2025-06-17',
      '2025-07-05',
      [3],
      [['Transit', 2850, 'USD']],
      'Shared transport now covers both cohorts, replacing the original quote.',
      { replaces: 'd:travel' },
    ),
    source(
      'witness',
      'Faculty minutes',
      '2025-07-01',
      '2025-07-08',
      [1, 5],
      [
        ['West hall', 16, 'places'],
        ['Coordinator', 'Meridian committee'],
      ],
      'The committee recorded the capacity of the smaller room.',
    ),
  ]
  const question = 'Does the summer studio meet both grant conditions?'
  return base(
    'university',
    'The Meridian grant',
    'University',
    question,
    'Trace a studio budget, a revised quote and room capacity back to a fictional university award.',
    ['Budget headroom', 'Orientation', 'Places offered'],
    docs,
    [
      rule('other', 'Non-teaching cost', 'sum', ['Materials', 'Transit']),
      rule('cost', 'Total cost', 'sum', ['Teaching cost', 'r:other']),
      rule('surplus', 'Budget headroom', 'difference', ['Grant ceiling', 'r:cost']),
      rule('budget', 'Within budget', 'atLeast', ['Grant ceiling', 'r:cost']),
      rule('seats', 'Places offered', 'sum', ['North hall', 'West hall']),
      rule('capacity', 'Enough places', 'atLeast', ['r:seats', 'Student minimum']),
      rule('root', 'Award conditions', 'all', ['r:budget', 'r:capacity'], {
        question,
        yes: 'The studio fits the budget and meets the minimum cohort size.',
        no: 'At least one award condition is not met.',
        note: 'The orientation date is not a condition of the award.',
      }),
    ],
  )
}
export const worlds = [finance(), lab(), software(), university()]
