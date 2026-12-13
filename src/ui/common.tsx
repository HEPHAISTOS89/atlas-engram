import { useEffect, useRef } from 'react'
import type { ButtonHTMLAttributes, ReactNode, KeyboardEventHandler } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  CircleDot,
  Diamond,
  FileText,
  X,
} from 'lucide-react'
import { clip } from '../engine/model.ts'
import { present } from '../engine/evidence.ts'
import type { Evaluation, Ref, Status } from '../engine/model.ts'
import { shortExcerpt } from '../engine/search.ts'

export function Mark() {
  return (
    <a href="#/" className="mark" aria-label="Tracefold home">
      <img width="33" height="33" src="./mark.svg" alt="" />
      <b>Tracefold</b>
    </a>
  )
}
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} className={'icon ' + className} {...props}>
      {children}
    </button>
  )
}
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
  onKeyDown,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    const input = d.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-focus]')
    if (!matchMedia('(pointer: coarse)').matches) input?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      onKeyDown={onKeyDown}
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(ev) => {
        ev.preventDefault()
        onClose()
      }}
      onClick={(ev) => {
        const b = ref.current!.getBoundingClientRect()
        if (
          ev.target === ev.currentTarget &&
          (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom)
        )
          onClose()
      }}
    >
      <div className="dialog-title">
        <h2>{title}</h2>
        <IconButton label="Close" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="dialog-inner">{children}</div>
    </dialog>
  )
}
export function FieldGuide({ close }: { close: () => void }) {
  return (
    <Dialog title="Field guide" onClose={close}>
      <div className="guide">
        <p className="intro">
          Tracefold connects answers to their sources and tracks what changes when a source is updated or
          removed.
        </p>
        <h3>Browse a case</h3>
        <p>
          Each pin on the cover marks one source. Terrain height reflects the local density of extracted
          entries, not performance or confidence. The largest archives show up to 120 sampled pins in
          disclosure order. Use the arrows to inspect them.
        </p>
        <h3>Trace a finding</h3>
        <p>
          Select any point on the map to recenter it. Diamonds are calculations, dots are reported values
          and a stack is a document. The map shows a neighborhood, not the entire archive. Search finds
          other branches.
        </p>
        <div className="guide-key">
          {(['Reported', 'Derived', 'Conflict', 'Unknown'] as Status[]).map((s) => (
            <State key={s} status={s} />
          ))}
        </div>
        <p>
          Reported means a source says it. Derived means a calculation or a chain of evidence passed its
          checks. Conflicting or missing inputs block results.
        </p>
        <h3>Bring your own records</h3>
        <p>
          Use a PDF, HTML, CSV, Markdown or a note. Check the text we read from English scans before saving.
          For a filing, name the issuer and check units and periods in the preview. For a note, try{' '}
          <b>Power: 116 W</b>. Use the same label to compare accounts. Use distinct labels for different
          dates or units. Mark a correction as a replacement to retire an older record.
        </p>
        <h3>Ask and inspect</h3>
        <p>
          Try <b>What was Apple’s R&amp;D growth from 2023 to 2025?</b> in The research premium. Open a
          calculation to inspect the evidence. Reviewers test earlier dates and missing sources. Ask in
          English. The local models rank passages, suggest excerpts and flag possible disagreements. A
          highlighted phrase is not a verified answer.
        </p>
        <p>
          For ownership, choose <b>Trace ownership</b> when adding a source. Ask{' '}
          <b>Who ultimately owns Tideglass?</b> The investigation stops if a link is missing or disputed.
        </p>
        <p>
          To connect notes, write <b>See [[Survey log]]</b> using the exact title of another source. When a
          question returns passages, Tracefold can follow two such links within the current view.
        </p>
        <h3>Rewind or remove</h3>
        <p>
          Valid on is when a record applies. Known by is when it became available. Recorded by is when it
          reached this library. Try <b>As of 2024-12-31,</b> before a question. Stress tests change a
          scenario, not the source. Sample staff are fictional custodians, not authors.
        </p>
        <h3>Stored in this browser</h3>
        <p>
          Text, metadata, formulas and runs go into local IndexedDB, not a cloud account. Private windows
          and clearing site data can erase them. Use the project menu to export a copy or clear a project.
          Files are not uploaded.
        </p>
      </div>
    </Dialog>
  )
}
export function GuideButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="bare guide-btn" onClick={onClick} aria-label="Field guide" title="Field guide">
      <BookOpen />
      <span>Field guide</span>
    </button>
  )
}
export const emblems = {
  Derived: Diamond,
  Reported: CircleDot,
  Conflict: AlertTriangle,
  Unknown: CircleDashed,
  Source: FileText,
  Matches: BookOpen,
}
export function State({ status }: { status: Status | 'Source' | 'Matches' }) {
  const Icon = emblems[status]
  return (
    <span className={'state ' + status}>
      <Icon />
      {status}
    </span>
  )
}
export function Item({
  e,
  id,
  open,
  after,
  prefix,
}: {
  e: Evaluation
  id: string
  open: (id: string) => void
  after?: string
  prefix?: string
}) {
  const f = e.nodes.get(id),
    doc = e.byId.get(id)
  if (!f && !doc) return null
  const value = f && present(f, true)
  const stat = f?.status || 'Source'
  const Icon = emblems[stat]
  return (
    <button className="item" onClick={() => open(id)}>
      {prefix && <span className="prefix">{prefix}</span>}
      <Icon className={'symbol ' + stat} />
      <span className="item-label">
        {f?.label || doc?.title}
        {after && <small>{after}</small>}
      </span>
      {value && value !== f?.label && <span className="item-value">{clip(value, 28)}</span>}
      <ChevronRight className="chev" />
    </button>
  )
}
export function Excerpts({
  e,
  refs,
  open,
  query = '',
  limit = 6,
}: {
  e: Evaluation
  refs: Ref[]
  open: (id: string, index: number) => void
  query?: string
  limit?: number
}) {
  return (
    <>
      {refs.slice(0, limit).map(({ doc, index }, i) => {
        const source = e.byId.get(doc),
          entry = source?.entries[index]
        if (!source || !entry || e.state.get(doc) !== 'Available') return null
        return (
          <button className="excerpt" key={doc + ':' + index} onClick={() => open(doc, index)}>
            <span>
              <b>[{i + 1}]</b> {source.title} <ChevronRight />
            </span>
            <q>{shortExcerpt(entry.quote, query, 220)}</q>
            <small>
              {entry.locator} · {source.origin}
            </small>
          </button>
        )
      })}
    </>
  )
}
export const ErrorNote = ({ value }: { value: string }) =>
  value ? (
    <p role="alert" className="error">
      <AlertTriangle />
      {value}
    </p>
  ) : null
export const Success = ({ msg }: { msg: string }) => (
  <div className="toast" role="status">
    <CheckCircle2 />
    {msg}
  </div>
)
