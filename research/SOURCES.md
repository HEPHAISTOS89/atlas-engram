# AAPL / Apple Inc. — an immutable EDGAR slice

`apple.json` is a small factual export from [SEC companyfacts](https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json) (uncompressed response SHA-256 f085735b4d08fb116ade18d24247ffabe11df8eb52eae6556b165831f15ef1ad). Snapshot taken 12 December 2026. No re-fetch on app load.

For each fiscal year 2020–2026: filter US GAAP facts in USD to 10-K filings with the **same** fy, end calendar year = fy, start calendar year = fy − 1, selecting the full year (earliest start, >350 days). Carry the period dates, filing date and accession as given, rather than using a later annual report's comparative period at ingestion time. The source links in the data point to accession index pages with the statements. The five fields are whole USD, not millions:

- revenue: RevenueFromContractWithCustomerExcludingAssessedTax
- rd: ResearchAndDevelopmentExpense
- netIncome: NetIncomeLoss
- grossProfit: GrossProfit
- operatingIncome: OperatingIncomeLoss

References: [API](https://www.sec.gov/search-filings/edgar-application-programming-interfaces), [2026 Form 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm). An increase in one metric and a decrease in another are not causal evidence.
