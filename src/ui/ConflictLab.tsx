import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import { signature } from '../engine/investigate.ts'
import { clip, type Ref, entryKey, unique, uid, frame, type Run } from '../engine/model.ts'
import { retrieve } from '../engine/search.ts'
import type { Reading } from '../neural/inference.ts'
import { ErrorNote, Item } from './common.tsx'
import { useWork } from './workspace.ts'
import { findRelated } from '../neural/index.ts'

type Match = Reading & Ref
const classify = (x: Reading) =>
  x.truncated || x.score < 0.8 || x.label === 'neutral'
    ? 'Unclear'
    : x.label === 'entailment'
      ? 'Possible support'
      : 'Possible conflict'
export function ConflictLab() {
  const { e, p, raw, scope, inspect, showSource, commit, go, claimToCheck } = useWork()
  const [claim, set] = useState(claimToCheck)
  const [busy, status] = useState('')
  const [result, save] = useState<{
    claim: string
    matches: Match[]
    mode: string
    available: number
    elapsed: number
  }>()
  const [message, warn] = useState('')
  const worker = useRef<Worker | null>(null)
  const token = useRef(0)
  const collisions = [...e.nodes.values()].filter((n) => n.status === 'Conflict' && !n.rule)
  const statements = e.available.flatMap((d) =>
    d.entries.flatMap((entry, i) =>
      entry.prose || entry.assertion === 'polarity' ? [{ doc: d.id, index: i, quote: entry.quote }] : [],
    ),
  )
  function abort() {
    ++token.current
    worker.current?.terminate()
    worker.current = null
    status('')
  }
  useEffect(() => {
    save(undefined)
    warn('')
    return abort
  }, [e])
  const [saving, writing] = useState(false)
  async function pin() {
    if (saving || !result) return
    const { claim, matches, available, elapsed, mode } = result
    const cited = matches.map(({ doc, index }) => ({ doc, index }))
    const selected = unique(cited.map((r) => entryKey(e.byId.get(r.doc)!, r.index)))
    const count = (label: string) => matches.filter((r) => classify(r) === label).length
    const detail = matches.length + ' of ' + available + ' passages checked · ' + mode + '.'
    const entry: Run = {
      id: uid(),
      at: new Date().toISOString(),
      ...frame(p, scope),
      question: claim,
      elapsed,
      status: 'Matches',
      answer:
        'Hypothesis · ' +
        count('Possible support') +
        ' possible supports and ' +
        count('Possible conflict') +
        ' possible conflicts. The model has not established whether this claim is true.',
      cited,
      selected,
      results: [],
      signature: signature(e, selected),
      candidates: available,
      hypothesis: { claim, assessed: matches.length, available },
      report: matches.map((r, i) => ({
        kind: 'quote',
        title:
          classify(r) + ' · ' + r.label + ' ' + r.score.toFixed(3) + (r.truncated ? ' · shortened' : ''),
        body: e.byId.get(r.doc)!.entries[r.index].quote,
        refs: [cited[i]],
      })),
      steps: [
        {
          actor: 'Wording check',
          ms: elapsed,
          detail: detail + ' Local nli-MiniLM2. Top class at least 0.80; shortened or neutral = unclear.',
        },
      ],
    }
    writing(true)
    try {
      await commit({ ...raw, runs: [entry, ...raw.runs] })
      go('investigate')
    } catch (err) {
      warn(String(err))
    } finally {
      writing(false)
    }
  }
  async function review() {
    const query = claim.trim()
    if (busy || !query) return
    const id = ++token.current,
      start = performance.now()
    warn('')
    save(undefined)
    status('Searching available text…')
    try {
      const sparse = retrieve(e, query)
      const dense = await findRelated(p, scope, query).catch(() => [])
      if (id !== token.current) return
      const ranks = new Map<string, number>()
      for (const order of [sparse, dense])
        order.forEach(({ id }, i) => {
          for (const r of e.nodes.get(id)?.refs || []) {
            const k = r.doc + '|' + r.index
            ranks.set(k, (ranks.get(k) || 0) + 1 / (12 + i))
          }
        })
      const score = (r: Ref) => ranks.get(r.doc + '|' + r.index) || 0
      const chosen = statements.sort((a, b) => score(b) - score(a)).slice(0, 16)
      const w = (worker.current ??= new Worker(new URL('../neural/nli.worker.ts', import.meta.url), {
        type: 'module',
      }))
      status('Loading the on-device classifier…')
      const timeout = window.setTimeout(() => {
        if (token.current === id) {
          abort()
          warn('Time limit reached. Try again.')
        }
      }, 150000)
      const fail = () => {
        window.clearTimeout(timeout)
        abort()
        warn('The local classifier could not start. No claim was evaluated.')
      }
      w.onerror = fail
      w.onmessageerror = fail
      w.onmessage = ({
        data,
      }: {
        data: { readings?: Reading[]; error?: string; progress?: number; total?: number }
      }) => {
        if (id !== token.current) return
        if (data.progress) {
          status('Comparing excerpt ' + data.progress + ' of ' + data.total + '…')
          return
        }
        window.clearTimeout(timeout)
        status('')
        if (!data.readings || data.readings.length !== chosen.length) {
          warn(data.error || 'Incomplete review. Retry.')
          return
        }
        const sorted = data.readings
          .map((v, i) => ({ ...v, ...chosen[i] }))
          .sort((a, b) => classify(a).localeCompare(classify(b)) || b.score - a.score)
        save({
          claim: query,
          elapsed: performance.now() - start,
          matches: sorted,
          available: statements.length,
          mode: dense.length ? 'Sparse + local embeddings' : 'Sparse search',
        })
      }
      w.postMessage({
        base: new URL('nli/', document.baseURI).href,
        claim: query,
        excerpts: chosen.map((x) => x.quote),
      })
    } catch (err) {
      if (token.current === id) {
        abort()
        warn(String(err))
      }
    }
  }
  return (
    <div className="conflict-lab">
      <h3>Conflicting records</h3>
      {collisions.length ? (
        collisions
          .slice(0, 50)
          .map((n) => <Item key={n.id} e={e} open={inspect} id={n.id} after={n.reason} />)
      ) : (
        <p>There are no incompatible values under the same field in this view.</p>
      )}
      <h3>Check a claim against the record</h3>
      {!statements.length ? (
        <p>Add a text passage to compare statements. Numerical tables are checked separately above.</p>
      ) : (
        <>
          <p>
            Search up to 16 passages for possible support or disagreement. The English model reads wording,
            not dates or facts. It cannot override a finding.
          </p>
          <form
            className="composer"
            onSubmit={(ev) => {
              ev.preventDefault()
              review()
            }}
          >
            <textarea
              required
              aria-label="Claim to check"
              rows={2}
              placeholder="Enter a claim, not a question"
              value={claim}
              maxLength={380}
              onChange={(ev) => set(ev.target.value)}
            />
            <div className="line">
              <small>Local model · 83 MB on first use</small>
              {busy ? (
                <button className="btn" type="button" onClick={abort}>
                  Cancel
                </button>
              ) : (
                <button className="btn primary" disabled={!claim.trim()} type="submit">
                  <Search />
                  Check claim
                </button>
              )}
            </div>
          </form>
          <ErrorNote value={message} />
          {busy && <p role="status">{busy}</p>}
          {!result && !busy && (
            <details open>
              <summary>Use an excerpt</summary>
              {statements.slice(0, 5).map((s, i) => (
                <button key={i} className="item" onClick={() => set(s.quote.slice(0, 380))}>
                  <span className="item-label">{clip(s.quote, 138)}</span>
                  <ArrowUpRight />
                </button>
              ))}
            </details>
          )}
          {result && (
            <>
              <div className="line hypothesis-heading">
                <h3>{result.claim}</h3>
                <button type="button" onClick={pin} disabled={saving} className="btn">
                  {saving ? 'Saving…' : 'Save as hypothesis'}
                </button>
              </div>
              <p>
                {result.mode} · {result.matches.length} of {result.available} passages checked. The score is
                the classifier’s top softmax, not the probability that the statement is true. Below 0.80 or
                truncated → unclear.
              </p>
              {result.matches.map((r, i) => {
                const d = e.byId.get(r.doc)
                if (!d || e.state.get(r.doc) !== 'Available') return null
                return (
                  <button className="excerpt" key={i} onClick={() => showSource(r.doc, r.index)}>
                    <span>
                      <b data-verdict={classify(r)}>{classify(r)}</b>
                      {d.title}
                    </span>
                    <q>{d.entries[r.index].quote}</q>
                    <small>
                      {d.entries[r.index].locator} · {d.known} · {r.label} {r.score.toFixed(3)}
                      {r.truncated ? ' · shortened' : ''}
                    </small>
                  </button>
                )
              })}
            </>
          )}
        </>
      )}
    </div>
  )
}
