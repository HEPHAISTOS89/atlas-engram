// Checked against the issuer PDFs before running ATLAS. Inputs here are
// base units, not the CSV magnitudes. The reader never receives these checks.
export const expected = [
  {
    entity: 'TD Bank Group',
    name: 'td.pdf',
    url: 'https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q4/q4-2025-news-release-en.pdf',
    title: 'TD Bank Group · Q4 and FY2025 results',
    valid: '2025-10-31',
    known: '2025-12-31',
    sha: '83a53de263f050485d215e725cb4a487f88114b7e9041887a17d228755b59b1d',
    page: 22,
    pages: 28,
    currency: 'CAD',
    divisor: 1e6,
    revenue: [57_223_000_000, 67_777_000_000],
    net: [8_842_000_000, 20_538_000_000],
  },
  {
    entity: 'Shopify',
    name: 'shop.pdf',
    url: 'https://s27.q4cdn.com/572064924/files/doc_financials/2025/q4/Shopify_Investor_Press_Release_Q4-25_FINAL.pdf',
    title: 'Shopify · Q4 and FY2025 results',
    valid: '2025-12-31',
    known: '2026-02-28',
    sha: 'f44d19f9b7b2e79ef28be713931bc4db76b6bcb905eb523f0664509c4675a734',
    page: 4,
    pages: 9,
    currency: 'USD',
    divisor: 1e6,
    revenue: [8_880_000_000, 11_556_000_000],
    net: [2_019_000_000, 1_231_000_000],
  },
  {
    entity: 'Agnico Eagle',
    name: 'aem.pdf',
    url: 'https://s205.q4cdn.com/243646470/files/doc_financials/annual/2025/2025-Annual-Report.pdf',
    title: 'Agnico Eagle · 2025 annual report',
    valid: '2025-12-31',
    known: '2026-06-30',
    sha: 'e1141c7846b3bfe59e505de81ad8f7f0a73bd2387afab5ba21787b8fe482f85a',
    page: 96,
    pages: 150,
    currency: 'USD',
    divisor: 1e3,
    revenue: [8_285_753_000, 11_907_851_000],
    net: [1_895_581_000, 4_461_461_000],
  },
]
export const hurdle =
  'Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?'
export const simple = 'Which companies grew net income faster than revenue from 2024 to 2025?'
export const bank = 'How did TD Bank Group net income grow from 2024 to 2025?'
export const rank = 'Which company had the highest revenue in 2025?'
export const missing = 'What was Shopify revenue in FY2028?'
export const conflict = 'What was Agnico Eagle net income in FY2025?'
