import { pathToFileURL } from 'node:url'
import { holdout, type targets } from './transfer.ts'
// Reading the GAAP rows, not adjusted numbers, estimates or segment amounts.
// Retail fiscal 2025 ends in calendar 2026. Do not relabel the target dates.
export const later: typeof targets = [
  {
    entity: 'UPS',
    file: 'ups.html',
    title: 'UPS · FY2025 10-K',
    known: '2026-03-31',
    valid: '2025-12-31',
    url: 'https://investors.ups.com/sec-filings/all-sec-filings/content/0001628280-26-008432/ups-20251231.htm',
    periods: ['FY2025', 'FY2024', 'FY2023'],
    gold: {
      Revenue: [88661, 91070, 90958],
      'Operating income': [7867, 8468, 9141],
      'Net income': [5572, 5782, 6708],
    },
    questions: [
      'How did UPS operating income change from 2023 to 2025?',
      'What was UPS revenue in 2024?',
      'UPS research spending in 2024',
    ],
  },
  {
    entity: 'Home Depot',
    file: 'hd.html',
    title: 'Home Depot · Q4 and FY2025 earnings release',
    known: '2026-02-24',
    valid: '2026-02-01',
    url: 'https://ir.homedepot.com/news-releases/2026/02-24-2026-110040985',
    periods: ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
    gold: {
      Revenue: [38198, 39704, 164683, 159514],
      'Operating income': [3849, 4495, 20890, 21526],
      'Gross profit': [12466, 13034, 54865, 53308],
      'Net income': [2571, 2997, 14156, 14806],
    },
    questions: [
      'Did Home Depot revenue outpace net income growth from 2024 to 2025?',
      'What was the operating margin for Home Depot in Q4 FY2025?',
      'Home Depot revenue FY2026',
    ],
  },
]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await holdout(process.argv[2], later), null, 2))
