// Two additional PDFs outside the previous four transfer rounds. Set the
// labels before the first parse. No post hoc period or issuer exclusions.
// "Known" is a conservative cutoff. Net income = before attribution.
import { pathToFileURL } from 'node:url'
import { holdout, type targets } from './transfer.ts'

// Contract with holdout(): gold in millions of USD; original p.12 is in thousands.
function thousands(...amounts: number[]) {
  return amounts.map((v) => {
    if ((v / 1000) * 1e6 !== v * 1000) throw Error('Gold conversion is not exact.')
    return v / 1000
  })
}
export const release: typeof targets = [
  {
    entity: 'Netflix',
    title: 'Netflix · Q4 2025 shareholder letter',
    file: 'netflix.pdf',
    url: 'https://s22.q4cdn.com/959853165/files/doc_financials/2025/q4/FINAL-Q4-25-Shareholder-Letter.pdf',
    known: '2026-03-31',
    valid: '2025-12-31',
    periods: ['Q4 FY2025', 'Q3 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
    gold: {
      Revenue: thousands(12050762, 11510307, 10246513, 45183036, 39000966),
      'Operating income': thousands(2956663, 3248247, 2272766, 13326603, 10417614),
      'Net income': thousands(2418521, 2546916, 1868607, 10981201, 8711631),
    },
    questions: [
      'Did Netflix net income grow faster than revenue from 2024 to 2025?',
      'What was the Netflix operating margin in Q3 FY2025?',
      'What was Netflix revenue in FY2028?',
    ],
  },
  {
    entity: 'AT&T',
    title: 'AT&T · Q4 2025 financial schedules',
    file: 'att.pdf',
    url: 'https://investors.att.com/~/media/Files/A/ATT-IR-V2/financial-reports/quarterly-earnings/2025/4Q-2025/4Q25_ATT_Financial_and_Operational_Schedules_and_Non_GAAP_Reconciliations.pdf',
    known: '2026-03-31',
    valid: '2025-12-31',
    periods: ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
    // PDF page 2 (printed p.1). Skip change columns and exclude attributed earnings.
    gold: {
      Revenue: [33466, 32298, 125648, 122336],
      'Operating income': [5788, 5326, 24162, 19049],
      'Net income': [4156, 4408, 23386, 12253],
    },
    questions: [
      'Did AT&T net income grow faster than revenue from 2024 to 2025?',
      'What was the AT&T operating margin in Q4 FY2025?',
      'What was AT&T revenue in FY2028?',
    ],
  },
]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await holdout(process.argv[2], release), null, 2))
