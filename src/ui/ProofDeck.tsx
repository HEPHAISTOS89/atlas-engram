import { useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Layers3 } from 'lucide-react'
import type { Run } from '../engine/model.ts'
import { useWork } from './workspace.ts'
import { Dialog, IconButton } from './common.tsx'
import './proof.css'

// Text on the right is the original, not a second rendering of the claim.
// Never show an unavailable reference, even while switching scope.
export function ProofDeck({ run }: { run: Run }) {
  const { e, showSource } = useWork()
  const [open, setOpen] = useState(false)
  const [cursor, choose] = useState(0)
  const leaves = run.cited.map(({ doc, index }, i) => {
    const src = e.byId.get(doc)
    if (!src || e.state.get(doc) !== 'Available' || !src.entries[index]) return undefined
    const statement = run.report?.find((s) => s.refs.some((r) => r.doc === doc && r.index === index))
    return { src, index, entry: src.entries[index], title: statement?.title || 'Evidence', i }
  })
  const active = leaves[cursor]
  const n = leaves.length
  if (!active || leaves.some((v) => !v)) return null
  const label = (i: number) => String(i + 1).padStart(2, '0')
  const prev = () => choose((i) => Math.max(0, i - 1))
  const next = () => choose((i) => Math.min(n - 1, i + 1))
  const count = Math.min(n, 5)
  const start = Math.min(Math.max(cursor - 2, 0), n - count)
  const close = () => setOpen(false)
  return (
    <>
      <button type="button" className="text-link proof-open" onClick={() => setOpen(true)}>
        <span className="fan" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>
          <Layers3 />
          Explore evidence
          <ArrowUpRight />
        </span>
      </button>
      {open && (
        <Dialog
          title="Evidence stack"
          wide
          onClose={close}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') next()
            else if (event.key === 'ArrowLeft') prev()
            else return
            event.preventDefault()
          }}
        >
          <div className="proof-view">
            <div className="proof-stack">
              {leaves.slice(start, start + count).map((leaf, p) => {
                if (!leaf) return null
                const selected = cursor === leaf.i
                const rank = p - (count - 1) / 2
                return (
                  <button
                    key={leaf.i}
                    className="proof-sheet"
                    aria-pressed={selected}
                    onClick={() => choose(leaf.i)}
                    style={
                      {
                        '--elevation': -rank,
                        '--move': Math.sign(leaf.i - cursor),
                        '--page': p,
                      } as CSSProperties
                    }
                  >
                    <span className="sheet-print">
                      <b>{label(leaf.i)}</b>
                      <strong>{leaf.title}</strong>
                      <span />
                      <small>{leaf.src.format}</small>
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="proof-detail">
              <div className="proof-controls">
                <span>
                  {label(cursor)} / {label(n - 1)}
                </span>
                <IconButton label="Previous evidence" disabled={!cursor} onClick={prev}>
                  <ArrowLeft />
                </IconButton>
                <IconButton label="Next evidence" disabled={cursor === n - 1} onClick={next}>
                  <ArrowRight />
                </IconButton>
              </div>
              <div role="status" aria-atomic="true" className="proof-quote">
                <div key={cursor}>
                  <small>{active.title}</small>
                  {active.entry.unit && typeof active.entry.value === 'number' ? (
                    <>
                      <blockquote>
                        {active.entry.unit} {active.entry.value.toLocaleString('en-US')}
                      </blockquote>
                      <p className="proof-unit">Source row: {active.entry.quote}</p>
                    </>
                  ) : (
                    <blockquote>{active.entry.quote}</blockquote>
                  )}
                  <b>{active.src.title}</b>
                  <p>
                    {active.entry.locator} · {active.src.known}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  close()
                  showSource(active.src.id, active.index)
                }}
              >
                Open source
                <ArrowUpRight />
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
