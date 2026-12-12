import { pathToFileURL } from 'node:url'
import { holdout, type targets } from './transfer.ts'
// Last pair: fiscal 2025 income statements, years in opposite orders. No
// document selector or expected value is available to the import pipeline.
// Known dates are conservative cutoffs, not inferred exact publication times.
export const frozen: typeof targets = [
  {
    entity: 'Amazon',
    file: 'amazon.pdf',
    title: 'Amazon · FY2025 annual report',
    known: '2026-06-30',
    valid: '2025-12-31',
    url: 'https://s2.q4cdn.com/299287126/files/doc_financials/2026/ar/Amazon-2025-Annual-Report.pdf',
    periods: ['FY2023', 'FY2024', 'FY2025'],
    gold: {
      Revenue: [574785, 637959, 716924],
      'Cost of sales': [304739, 326288, 356414],
      'Operating expenses': [537933, 569366, 636949],
      'Operating income': [36852, 68593, 79975],
      'Net income': [30425, 59248, 77670],
    },
    questions: [
      'Did Amazon operating income outpace sales growth from 2023 to 2025?',
      'How much was Amazon net income in 2024?',
      'What was Amazon revenue in FY2028?',
    ],
  },
  {
    entity: 'Nike',
    file: 'nike.html',
    title: 'Nike · FY2025 10-K',
    known: '2025-07-17',
    valid: '2025-05-31',
    url: 'https://investors.nike.com/sec-filings/all-sec-filings/content/0000320187-25-000047/nke-20250531.htm',
    periods: ['FY2025', 'FY2024', 'FY2023'],
    gold: {
      Revenue: [46309, 51362, 51217],
      'Cost of sales': [26519, 28475, 28925],
      'Gross profit': [19790, 22887, 22292],
      'Income tax expense': [666, 1000, 1131],
      'Net income': [3219, 5700, 5070],
    },
    questions: [
      'Did Nike revenue outpace net income growth from 2024 to 2025?',
      'What was the gross margin for Nike in 2025?',
      'What was Nike revenue in 2027?',
    ],
  },
]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await holdout(process.argv[2], frozen), null, 2))
