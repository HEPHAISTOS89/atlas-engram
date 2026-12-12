import issuers from '../../research/issuers.atlas.json' with { type: 'json' }
import { worlds as originals } from './worlds.ts'
import { makeProject, type Project } from './model.ts'
import { parseCollection } from './collection.ts'
import { linkSeries, organization } from './experiments.ts'

// A saved view, not an answer key. Discover comparable annual series at
// ingestion; the question engine receives the resulting project like any other.
export function financialCase(): Project {
  const docs = parseCollection(JSON.stringify(issuers)).map((d, i) => ({
    ...d,
    id: 'd:filing-' + (i + 1),
    origin: 'Public' as const,
    note:
      d.format === 'CSV'
        ? 'Statement extract in USD millions. The index uses whole dollars. Dates are this record’s coverage and disclosure, not the earliest publication of comparative periods. Custody is illustrative.'
        : 'Short excerpt. Period-specific management commentary is not proof of a five-year cause. Custody is illustrative.',
    owners: [['Central archive', 'Reporting'], ['Research'], ['Reporting', 'Research']][i % 3],
  }))
  const p = linkSeries({
    ...makeProject(
      'portfolio',
      'The research premium',
      'Which companies grew R&D faster than revenue from 2020 to 2025, and why?',
    ),
    origin: 'Public',
    domain: 'Financial intelligence',
    description:
      'Follow research spending across Apple, Alphabet and Microsoft. Trace the numbers back to filings and management commentary.',
    tips: [
      'How much did Microsoft spend on R&D in 2025?',
      'Compare Apple and Alphabet revenue growth from 2020 to 2025.',
      'Why did Apple increase R&D in 2025?',
    ],
    docs,
  })
  p.focus = p.rules.find((r) => r.label.includes('R&D') && r.label.endsWith('2020–2025'))?.id || docs[0].id
  return p
}

export const worlds = [financialCase(), ...originals, organization()]
