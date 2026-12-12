"""Build the numeric and transcript case from annual statements. Requires Beautiful Soup, local MS annual-report files. No requests in the app."""
from pathlib import Path
import json, re, sys, hashlib
from bs4 import BeautifulSoup
root=Path(__file__).resolve().parents[1]
folder=Path(sys.argv[1])
rows=[]
def financial(name,years,valid,known,link,values,locator):
    cols=",".join(map(str,years))
    lines=['Metric,'+cols]
    for field,vals in zip(('Total revenue','Research and development','Net income'),values,strict=True):
        assert len(vals)==len(years)
        lines.append(field+','+','.join(map(str,vals)))
    rows.append(dict(title=f'{name} · FY{years[0]} · {locator}',entity=name,known=known,valid=valid,url=link,unit="USD millions",text='\n'.join(lines),format='CSV'))
def narrative(name,period,valid,known,link,excerpt,where):
    assert len(excerpt.split())<=25
    rows.append(dict(title=f'{name} · {period} · {where}',entity=name,known=known,valid=valid,url=link,text=excerpt,format='Text'))
edgar='https://www.sec.gov/Archives/edgar/data/'
for y in json.loads((root/'research/apple.json').read_text()):
    if y['fiscalYear']>2025: continue
    values=[[y[k]//10**6] for k in ('revenue','rd','netIncome')]
    assert all(y[k]%10**6==0 for k in ('revenue','rd','netIncome'))
    financial('Apple',[y['fiscalYear']],y['end'],y['filed'],y['url'],values,'10-K · US GAAP')
narrative('Apple','FY2025','2025-09-27','2025-10-31',edgar+'320193/000032019325000079/aapl-20250927.htm',
    'The growth in R&D expense during 2025 compared to 2024 was primarily driven by increases in headcount-related expenses and infrastructure-related costs.',
    '10-K · Item 7 · Operating Expenses')
# The prior two periods in each comparative table enter only when that particular filing is known.
financial('Alphabet',[2022,2021,2020],'2022-12-31','2023-02-03',edgar+'1652044/000165204423000016/goog-20221231.htm',[[282836,257637,182527],[39500,31562,27573],[59972,76033,40269]],'10-K · Income p. 48')
financial('Alphabet',[2025,2024,2023],'2025-12-31','2026-02-05',edgar+'1652044/000165204426000018/goog-20251231.htm',[[402836,350018,307394],[61087,49326,45427],[132170,100118,73795]],'10-K · Income p. 49')
narrative('Alphabet','Q4 FY2025','2025-12-31','2026-02-04','https://abc.xyz/investor/events/event-details/2026/2025-Q4-Earnings-Call-2026-Dr_C033hS6/default.aspx',
    'R&D expense increased by 42%, driven by compensation and depreciation.',
    'Earnings call · CFO · Q4 costs')
for yr in range(2020,2026):
    p=folder/f'ms{yr-2000}.html'
    soup=BeautifulSoup(p.read_bytes(),'html.parser')
    page=' '.join(' '.join(soup.stripped_strings).split())
    for t in soup.select('table'):
        lines=[' '.join(row.stripped_strings) for row in t.select('tr')]
        if all(x in ' '.join(lines).lower() for x in ('total revenue','research and development','net income','year ended june 30')):
            break
    else: raise ValueError('Missing income statement')
    assert 'millions' in lines[0] and str(yr) in lines[1]
    values=[[int(re.search('[0-9][0-9,]*',next(line for line in lines if line.startswith(label)))[0].replace(',',''))] for label in ('Total revenue','Research and development','Net income')]
    date=re.search(r'Seattle, Washington July (\d+), '+str(yr),page)[1]
    url=f'https://www.microsoft.com/investor/reports/ar{yr-2000}/index.html'
    financial('Microsoft',[yr],f'{yr}-06-30',f'{yr}-07-{date}',url,values,'Annual report · Income')
    if yr==2025:
        excerpt='Research and development expenses increased $3.0 billion or 10% driven by investments in cloud and AI engineering and Gaming'
        assert excerpt in page
        narrative('Microsoft','FY2025',f'{yr}-06-30',f'{yr}-07-{date}',url,excerpt,'Annual report · Operating expenses (excerpt)')
    print(yr,hashlib.sha256(p.read_bytes()).hexdigest())
dest=root/'research/issuers.atlas.json'
dest.write_text(json.dumps(dict(sources=rows),indent=2,ensure_ascii=False)+'\n')
