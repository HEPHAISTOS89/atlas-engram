"""Rebuild the second-industry extract from SEC's public Companyfacts JSON for CIK 766421 (local path)."""
from pathlib import Path
import json, sys
src = json.loads(Path(sys.argv[1]).read_text())
assert int(src['cik']) == 766421
tags = {'Net income':'NetIncomeLoss', 'Operating income':'OperatingIncomeLoss',
        'Income tax expense':'IncomeTaxExpenseBenefit',
        'Cash from operations':'NetCashProvidedByUsedInOperatingActivities'}
sources = []
for year in range(2021, 2026):
    lines, ids = [], set()
    for label, tag in tags.items():
        fact, = (r for r in src['facts']['us-gaap'][tag]['units']['USD']
          if r['form']=='10-K' and r['fy']==year
          and r.get('start')==f'{year}-01-01' and r['end']==f'{year}-12-31')
        ids.add((fact['accn'],fact['end'],fact['filed']))
        lines.append(f"{label} {year}: {fact['val']} USD")
    (accession,valid,known), = ids
    url = 'https://www.sec.gov/Archives/edgar/data/766421/'+accession.replace('-','')+'/'+accession+'-index.html'
    sources.append(dict(title=f'Alaska Air Group · FY{year} 10-K · {accession}', valid=valid,
                  known=known, owners=['Financial reporting'],url=url,text='\n'.join(lines),format='Text'))
dst = Path(__file__).resolve().parents[1]/'public/research/held-out.atlas.json'
dst.write_text(json.dumps({'sources':sources},indent=2,ensure_ascii=False)+'\n')
