import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Download, Play, RotateCcw } from 'lucide-react'
import { Mark } from './common.tsx'
import { navigate, download } from './storage.ts'
import study from '../../docs/measurements/local-22.json'
import qwen from '../../docs/measurements/instruct.json'
import { passed as first } from '../../docs/measurements/frozen-first.json'
import { passed as repeat, total as checked } from '../../docs/measurements/frozen.json'
import './evaluation.css'

const pct = (x: number) => (x * 100).toFixed(1) + '%'
const metricLabels = { ndcg: 'nDCG', recall: 'Recall', precision: 'Precision', mrr: 'MRR' }
type Metric = keyof typeof metricLabels
const {
  docs,
  sentences,
  questions,
  rows,
  filings,
  load,
  timeline,
  knownPassage,
  retrieved,
  tables,
  ownership,
  archive,
} = study
const sections = ['Papers', 'Passages', 'Answers', 'Scale', 'Reproduce'] as const
const nf = (n: number) => n.toLocaleString('en-US')
function Ranking({ papers }: { papers: boolean }) {
  const [metric, pick] = useState<Metric>('recall')
  const r = docs.methods,
    s = sentences.passage
  const methods: [string, Record<Metric, number>][] = papers
    ? [
        ['Lexical', r.lexical],
        ['Vector only', r.vector],
        ['Lexical + concepts', r.sparse],
        ['Tracefold · bounded', r.browser],
        ['Hybrid · full index', r.hybrid],
      ]
    : [
        ['Lexical', s.lexical],
        ['Vector only', s.vector],
        ['Hybrid', s.hybrid],
      ]
  const k = papers ? docs.k : s.k
  const highest = Math.max(...methods.map(([, m]) => m[metric]))
  return (
    <section className="study-layout">
      <div>
        <h2>{papers ? 'Find the paper.' : 'Find the sentence.'}</h2>
        <p>
          {papers
            ? 'Across ' +
              nf(docs.papers) +
              ' research abstracts, which methods retrieve the papers that can support or refute a claim?'
            : 'When we already know the cited papers, can we locate the exact sentences identified by human reviewers?'}
        </p>
        <div className="rank-controls" role="group" aria-label="Ranking measure">
          {(Object.keys(metricLabels) as Metric[]).map((key) => (
            <button key={key} aria-pressed={metric === key} onClick={() => pick(key)}>
              {metricLabels[key]}@{k}
            </button>
          ))}
        </div>
        <figure className="rank-plot" aria-label={metricLabels[metric] + ' at ' + k}>
          {methods.map(([name, m]) => (
            <div className={'rank-method' + (m[metric] === highest ? ' leader' : '')} key={name}>
              <span>{name}</span>
              <i aria-hidden="true">
                <b style={{ width: m[metric] * 100 + '%' }} />
              </i>
              <strong>
                {metric === 'recall' || metric === 'precision' ? pct(m[metric]) : m[metric].toFixed(3)}
              </strong>
            </div>
          ))}
          <figcaption>
            {
              {
                recall: 'Fraction of relevant results retrieved.',
                precision: 'Fraction of returned slots occupied by a relevant result.',
                mrr: 'Reciprocal rank of the first match, or zero for no match.',
                ndcg: 'Relevance discounted by rank, relative to an ideal ordering.',
              }[metric]
            }{' '}
            Mean over {papers ? docs.queries : s.queries} claims.
          </figcaption>
        </figure>
      </div>
      <aside>
        <small>{papers ? 'BEIR · SciFact' : 'SciFact · Evidence spans'}</small>
        <h3>{papers ? 'The trade-off' : 'Contradictions are harder'}</h3>
        {papers ? (
          <>
            <p>
              MiniLM scores up to 128 candidates. A separate full-passage index can recover missed matches.
              In a separate nDCG@10 analysis, its score improved over lexical search for{' '}
              {docs.differencesFromLexical.browser.better} claims and fell for{' '}
              {docs.differencesFromLexical.browser.worse}. Vector search alone did worse on average.
            </p>
            <p>
              The full hybrid comparison embeds every abstract. The corpus has no dependency graph or
              historical revisions. This measures search, not answer quality.
            </p>
          </>
        ) : (
          <>
            <p>
              On {sentences.nli.total} human-selected evidence pairs the local classifier flagged{' '}
              {sentences.nli.contradiction.predicted} contradictions.{' '}
              {sentences.nli.contradiction.truePositive} were correct. It found only{' '}
              {pct(sentences.nli.contradiction.recall)} of the labeled contradictions.
            </p>
            <p>A model score over 0.80 is a lead, not a verdict. Check the sources yourself.</p>
            <details>
              <summary>Can the reader find an answer?</summary>
              <p>
                On {knownPassage.total} SQuAD 2.0 questions, the local reader matched {knownPassage.exact}{' '}
                gold answers or abstentions given the correct paragraph, and {retrieved.exact} after a
                four-passage search in the same article.
              </p>
              <p>
                It suggested a span for {retrieved.plausibleYetUnanswerable} of {retrieved.unanswerable}{' '}
                unanswerable questions. This is why spans are leads only.
              </p>
            </details>
          </>
        )}
        <a
          href={
            papers ? 'https://github.com/beir-cellar/beir' : 'https://aclanthology.org/2020.emnlp-main.609/'
          }
          rel="noreferrer"
          target="_blank"
        >
          Dataset and authors <ArrowUpRight />
        </a>
      </aside>
    </section>
  )
}
function Answers() {
  const a = questions.agent
  return (
    <section className="study-layout">
      <div>
        <h2>Can the answer be checked?</h2>
        <p>
          22 pairs of questions on two public extracts and synthetic records. This diagnostic set is visible
          during development. It is not a blind accuracy estimate.
        </p>
        <table>
          <caption>Correct answers out of {questions.probes}</caption>
          <tbody>
            <tr>
              <th>Vector RAG · FLAN-T5 small</th>
              <td>{questions.generated.vectorRAG.correct}</td>
            </tr>
            <tr>
              <th>Graph + time · FLAN-T5 small</th>
              <td>{questions.generated.graphTimeRAG.correct}</td>
            </tr>
            <tr>
              <th>Vector RAG · Qwen 1.5B</th>
              <td>{qwen.summary.vector.correct}</td>
            </tr>
            <tr>
              <th>Graph + time · Qwen 1.5B</th>
              <td>{qwen.summary.graphTime.correct}</td>
            </tr>
            <tr>
              <th>Tracefold · tools and reviews</th>
              <td>{a.complete}</td>
            </tr>
          </tbody>
        </table>
        <p>
          The local generators saw up to five records. Tracefold could inspect the whole eligible set. These
          are strict scalar, conflict or abstention tasks. They favor deterministic tools and cannot
          establish superiority to a general-purpose language model. Qwen outputs are from an earlier run
          with identical inputs.
        </p>
        <details>
          <summary>Inspect the individual prompts</summary>
          {questions.scores.map((r) => (
            <div key={r.id} className="test-case">
              <b>{r.question}</b>
              <span>{r.run.answer}</span>
              <small>
                Expected: {r.expected} · Tracefold: {r.run.complete ? 'pass' : 'miss'} · {r.run.status}
              </small>
              <small>
                Qwen: {qwen.summary.vector.results.find((x) => x.id === r.id)?.text || 'empty'} · with graph
                and time: {qwen.summary.graphTime.results.find((x) => x.id === r.id)?.text || 'empty'}
              </small>
              <small>
                FLAN: {r.rag.text || 'empty'} · with graph and time: {r.withMemory.text || 'empty'}
              </small>
            </div>
          ))}
        </details>
      </div>
      <aside>
        <small>Separate document check</small>
        <h3>From the filings</h3>
        <p>
          On {filings.documents} full HTML and PDF sources, the importer found {filings.verified} of{' '}
          {filings.total} audited target values from three filings with traceable source locations.
        </p>
        <p>
          These files helped refine the parser. On two new reports, Amazon and Nike, the engine found{' '}
          {first} of {checked} amounts at first. It flagged {checked - first} conflicts: channel sales and
          expense allocations were mistaken for company totals.
        </p>
        <p>
          After correction: {repeat} of {checked}. That is a regression result, not an estimate for new
          filings.
        </p>
        <details>
          <summary>Can it find the right financial rows?</summary>
          <p>
            On {rows.n} FinQA development questions, given the correct page, the top three results recovered{' '}
            {pct(rows.methods.atlas.recall)} of the evidence on average, versus{' '}
            {pct(rows.methods.lexical.recall)} for lexical search and {pct(rows.methods.vector.recall)} for
            vectors. Full hybrid search tied Tracefold.
          </p>
          <p>
            All needed rows appeared in the top three on {pct(rows.methods.atlas.allThree)} of questions.
            This tests retrieval, not financial reasoning.
          </p>
        </details>
        <details>
          <summary>Did the amounts keep their scale?</summary>
          <p>
            On {tables.eligible} of {tables.pages} distinct FinQA pages with year columns and an explicit
            scale, the parser read {tables.correct} of {tables.scored} amounts from tables converted to CSV.
            A second reader checked {tables.audited}, including {tables.negative} negatives. This is a
            regression test, not a PDF-layout score.
          </p>
        </details>
        <details>
          <summary>What if one link goes missing?</summary>
          <p>
            Tracefold followed an alias through one to fourteen parents to a reported amount in{' '}
            {ownership.amountAndEntity.passed} of {ownership.amountAndEntity.n} synthetic cases. It withheld
            the amount in {nf(ownership.removeEachRequiredSource.passed)} of{' '}
            {nf(ownership.removeEachRequiredSource.n)} single-source removals.
          </p>
        </details>
        <a href="#/portfolio/investigate">
          Try the financial case <ArrowUpRight />
        </a>
      </aside>
    </section>
  )
}
const loads = {
  ingestion: 'Ingest',
  index: 'Index',
  retrieval: 'Rank',
  newInvestigation: 'Investigate',
} as const
function Scale() {
  const [mode, change] = useState<keyof typeof loads>('newInvestigation')
  const interrupted = load.interrupted,
    t = timeline.counts
  return (
    <section className="study-layout">
      <div>
        <h2>How does it scale?</h2>
        <p>
          Synthetic readings on one {load.runtime.cpu}. Choose a stage to see median and tail latency in
          milliseconds.
        </p>
        <div className="rank-controls" role="group" aria-label="Benchmark stage">
          {(Object.keys(loads) as (keyof typeof loads)[]).map((id) => (
            <button key={id} aria-pressed={mode === id} onClick={() => change(id)}>
              {loads[id]}
            </button>
          ))}
        </div>
        <table className="timings">
          <caption>
            {load.scaling[0].timings[mode].n} timed samples per size · {loads[mode]}
          </caption>
          <thead>
            <tr>
              <th>Records</th>
              <th>p50</th>
              <th>p95</th>
              <th>p99</th>
            </tr>
          </thead>
          <tbody>
            {load.scaling.map((row) => (
              <tr key={row.records}>
                <th>{nf(row.records)}</th>
                {(['p50', 'p95', 'p99'] as const).map((k) => (
                  <td key={k}>{row.timings[mode][k].toFixed(2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Rank reuses the term index. Investigate builds a fresh graph and index, answers a two-field
          question and checks the calculation. No file I/O, model inference or counterfactual reviews in
          this table.
        </p>
        <details>
          <summary>With workers, reviews and durable commits</summary>
          <p>
            Throughput for {load.pool[0].load} jobs on a {load.pool[0].recordsPerProject}-record project,
            including both reviews and a local SQLite journal.
          </p>
          {load.pool.map((p) => (
            <div className="test-case" key={p.workers}>
              {p.workers} {p.workers === 1 ? 'worker' : 'workers'} · {p.jobsPerSecond.toFixed(1)} jobs/s ·{' '}
              {p.correct} correct
            </div>
          ))}
        </details>
      </div>
      <aside>
        <small>Failure tests</small>
        <h3>Stop a worker.</h3>
        <p>
          In a separate batch, {interrupted.workerTerminations} workers were terminated after claiming a
          task. {interrupted.recovered} affected jobs recovered. {interrupted.duplicate} duplicate commits.
        </p>
        <h3>Turn back time.</h3>
        <p>
          Tested {nf(t.cutoffs)} combinations of three dates. {t.futureCited} citations from the future. Of{' '}
          {nf(t.shouldInvalidate)} cases requiring invalidation, {nf(t.invalidated)} were caught.
        </p>
        <p>Six synthetic sources, not a production archive.</p>
        <details>
          <summary>Beyond the browser limit</summary>
          <p>
            The separate on-disk archive grew to {nf(archive.documentsAfter)} short synthetic documents,
            with up to {archive.readers} readers and {archive.writers} writers. At {nf(archive.documents)}{' '}
            documents, exact-key lookup took {archive.lookupMs.p95.toFixed(2)} ms at p95. This is not
            end-to-end investigation latency.
          </p>
        </details>
      </aside>
    </section>
  )
}
type Check = {
  id: string
  question: string
  answer: string
  expected: number | string
  valid: string
  known: string
  total: number
  matched: number
  required: number
  ok: boolean
}
function Repeat() {
  const [seed, change] = useState(String(questions.seed))
  const [running, wait] = useState(false),
    [error, report] = useState(''),
    [items, show] = useState<Check[]>([])
  const [time, elapsed] = useState(0)
  const [used, pin] = useState('')
  const agent = useRef<Worker | null>(null)
  useEffect(
    () => () => {
      agent.current?.terminate()
    },
    [],
  )
  function run() {
    if (!/^\d{1,9}$/.test(seed)) return report('Use a seed of one to nine digits.')
    report('')
    elapsed(0)
    wait(true)
    show([])
    pin(seed)
    try {
      const w = new Worker(new URL('../evaluation/battery.worker.ts', import.meta.url), { type: 'module' })
      agent.current = w
      function finish() {
        w.terminate()
        wait(false)
      }
      w.onmessage = ({ data }) => {
        if (data.type === 'probe') show((prev) => [...prev, data.entry])
        else if (data.type === 'finish') {
          elapsed(data.elapsed)
          finish()
        } else {
          report(data.message)
          finish()
        }
      }
      w.onerror = () => {
        report('Local checks failed. Reload the page to try again.')
        finish()
      }
      w.postMessage({ seed: Number(seed) })
    } catch {
      report('Local worker unavailable.')
      wait(false)
    }
  }
  return (
    <section className="study-layout">
      <div>
        <h2>Try another seed.</h2>
        <p>
          Generate a company, amounts and distracting records. Run the symbolic planner and both
          counter-investigations against these and the fixed cases. No saved projects are opened.
        </p>
        <form
          className="replay-form"
          onSubmit={(ev) => {
            ev.preventDefault()
            run()
          }}
        >
          <label>
            Seed
            <input
              inputMode="numeric"
              type="text"
              maxLength={9}
              value={seed}
              disabled={running}
              onChange={(ev) => change(ev.target.value)}
            />
          </label>
          <button
            type="button"
            title="New random seed"
            aria-label="New random seed"
            disabled={running}
            className="btn"
            onClick={() => change(String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000000))}
          >
            <RotateCcw />
          </button>
          <button disabled={running} type="submit" className="btn primary">
            <Play /> Run {questions.probes} probes
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {items.length > 0 && (
          <>
            <div className="replay-summary" role="status">
              {items.filter((x) => x.ok).length} of {items.length} passed · seed {used} ·{' '}
              {running ? 'running' : time.toFixed(1) + ' ms'}
              {!running && (
                <button
                  className="text-link"
                  onClick={() =>
                    download(
                      'Tracefold-probes-' + used + '.json',
                      JSON.stringify({ seed: used, items, elapsedMs: time }, null, 2),
                      'application/json',
                    )
                  }
                >
                  <Download /> Results
                </button>
              )}
            </div>
            {items.map((x) => (
              <details key={x.id} className="test-case">
                <summary>
                  <span>{x.ok ? 'Pass' : 'Miss'}</span> {x.question}
                </summary>
                <p>{x.answer}</p>
                <small>
                  Expected: {x.expected} · Valid {x.valid} · Known {x.known} · {x.matched}/{x.required}{' '}
                  reference matches
                </small>
              </details>
            ))}
          </>
        )}
      </div>
      <aside>
        <small>Method</small>
        <h3>Where to look next</h3>
        <p>
          The live probes check arithmetic, paired phrasings, scope changes, disagreements and missing
          evidence. They do not rerun the larger model or performance benchmarks.
        </p>
        <p>
          For the complete study use the pinned datasets, models and scripts in the local source archive.
        </p>
        <code>npm run evaluate</code>
      </aside>
    </section>
  )
}
export function Evaluation() {
  const [tab, select] = useState<(typeof sections)[number]>('Papers')
  return (
    <main className="study">
      <header>
        <div className="wrap bar">
          <Mark />
          <button className="bare" onClick={() => navigate()}>
            <ArrowLeft /> Library
          </button>
        </div>
      </header>
      <div className="wrap study-body">
        <div className="study-heading">
          <h1>
            Evaluation <em>lab.</em>
          </h1>
        </div>
        <nav className="tabs" aria-label="Evaluation views">
          {sections.map((name) => (
            <button
              key={name}
              className={tab === name ? 'selected' : ''}
              aria-pressed={tab === name}
              onClick={() => select(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        {tab === 'Answers' ? (
          <Answers />
        ) : tab === 'Scale' ? (
          <Scale />
        ) : tab === 'Reproduce' ? (
          <Repeat />
        ) : (
          <Ranking key={tab} papers={tab === 'Papers'} />
        )}
      </div>
    </main>
  )
}
