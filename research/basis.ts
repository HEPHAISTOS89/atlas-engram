import { pathToFileURL } from 'node:url'
import { holdout, type targets } from './transfer.ts'
// Beverage & environmental services: distinguish operating revenue, consolidated
// income before attribution, and net income attributable to owners. The target
// labelled Net income is the consolidated amount, not the EPS numerator.
// WM's raw file was unavailable (403). Do not count it; --with-wm expects a user-supplied original PDF.
export const basis: typeof targets = [
  {
    entity: 'Coca-Cola',
    file: 'ko.html',
    title: 'Coca-Cola · FY2025 10-K',
    known: '2026-02-20',
    valid: '2025-12-31',
    url: 'https://investors.coca-colacompany.com/filings-reports/all-sec-filings/content/0001628280-26-010047/ko-20251231.htm',
    periods: ['FY2025', 'FY2024', 'FY2023'],
    gold: {
      Revenue: [47941, 47061, 45754],
      'Gross profit': [29544, 28737, 27234],
      'Operating income': [13762, 9992, 11311],
      'Net income': [13137, 10649, 10703],
      'Cost of sales': [18397, 18324, 18520],
    },
    questions: [
      'Did Coca-Cola operating income grow faster than sales from 2023 to 2025?',
      'How much was Coca-Cola gross profit in 2024?',
      'What was Coca-Cola revenue in FY2027?',
    ],
  },
  {
    entity: 'Waste Management',
    file: 'wm.pdf',
    title: 'Waste Management · Q4 and FY2025 earnings release',
    known: '2026-01-28',
    valid: '2025-12-31',
    url: 'https://investors.wm.com/static-files/b205de78-0616-4ed9-9ac8-0ecbbd943527',
    periods: ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
    gold: {
      Revenue: [6313, 5893, 25204, 22063],
      'Operating income': [1155, 919, 4308, 4063],
      'Income tax expense': [193, 102, 717, 713],
      'Net income': [742, 598, 2709, 2745],
    },
    questions: [
      'Did Waste Management revenue outpace net income growth from 2024 to 2025?',
      'What was the operating margin for Waste Management in Q4 FY2025?',
      'Waste Management revenue FY2026',
    ],
  },
]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(
    JSON.stringify(
      await holdout(process.argv[2], process.argv.includes('--with-wm') ? basis : basis.slice(0, 1)),
      null,
      2,
    ),
  )
