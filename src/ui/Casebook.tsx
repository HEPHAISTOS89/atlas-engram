import { useMemo, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, X } from 'lucide-react'
import { evaluate } from '../engine/evidence.ts'
import type { Project } from '../engine/model.ts'
import { clip, dateText } from '../engine/model.ts'
import { IconButton } from './common.tsx'
import './casebook.css'

// Debossed contour lines on the binding, not a data visualization.
const engraving = Array.from({ length: 45 }, (_, i) => {
  const k = i / 44
  const y = 98 + k * 125
  const up = 72 * Math.sin(k * Math.PI)
  return (
    'M-12 ' +
    y +
    ' C90 ' +
    (y - up * 1.8) +
    ' 158 ' +
    (y + 70 - up * 0.7) +
    ' 245 ' +
    (y - 26) +
    ' S370 ' +
    (y - 140 + k * 58) +
    ' 520 ' +
    (y - 56 + k * 64)
  )
})

export function Foil() {
  return (
    <svg
      className="foil-lines"
      viewBox="0 0 500 260"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {engraving.map((d, i) => (
        <path
          d={d}
          key={i}
          stroke="currentColor"
          opacity={i % 5 === 0 ? 0.95 : 0.55}
          strokeWidth={i % 5 === 0 ? 1.6 : 0.85}
        />
      ))}
    </svg>
  )
}

function Casebook({ project }: { project: Project }) {
  const [index, turn] = useState(-1)
  const sources = useMemo(() => evaluate(project).available, [project])
  const source = sources[index]
  const previous = () => turn((i) => Math.max(-1, i - 1))
  const next = () => turn((i) => (i >= sources.length - 1 ? -1 : i + 1))
  const page = source && clip(source.text || source.entries[0]?.quote || source.title, 174)
  return (
    <div
      className={'casebook' + (source ? ' reading-file' : '')}
      role="group"
      aria-label="Preview the fictional Tideglass case"
      onKeyDown={(ev) => {
        if (ev.key === 'ArrowLeft') previous()
        else if (ev.key === 'ArrowRight') next()
        else if (ev.key === 'Escape') turn(-1)
        else return
        ev.preventDefault()
      }}
    >
      <div
        className="book-object"
        onPointerMove={(ev) => {
          if (ev.pointerType !== 'mouse' || source || matchMedia('(prefers-reduced-motion:reduce)').matches)
            return
          const box = ev.currentTarget.getBoundingClientRect()
          const x = (ev.clientX - box.x) / box.width - 0.5,
            y = (ev.clientY - box.y) / box.height - 0.5
          const style = ev.currentTarget.style
          style.setProperty('--pitch', -10 * y + 'deg')
          style.setProperty('--yaw', 14 * x + 'deg')
          style.setProperty('--glint', -x * 90 + '%')
        }}
        onPointerLeave={(ev) => {
          for (const p of ['--pitch', '--yaw', '--glint']) ev.currentTarget.style.removeProperty(p)
        }}
      >
        <button
          type="button"
          className="binding"
          disabled={!sources.length}
          aria-label={
            source
              ? index === sources.length - 1
                ? 'Return to cover'
                : 'Turn the page'
              : 'Open the Tideglass file'
          }
          onClick={next}
        />
        <span className="volume" aria-hidden="true">
          <span className="back-board" />
          <span className="leaves" />
          <span className="insert-slip" />
          <span className="insert-slip second-slip" />
          <span className="front-board">
            <span className="binder-logo">
              <img alt="" src="./mark.svg" />
              Tracefold
            </span>
            <span className="binder-title">{project.title}</span>
            <span className="binder-year">Fictional case &nbsp; / &nbsp; FY2025</span>
            <Foil />
            <span className="binder-foot">
              <span>{String(project.docs.length).padStart(2, '0')} DOCUMENTS</span>
              <span>01</span>
            </span>
            <span className="bookmark" />
          </span>
        </span>
        {source && (
          <span className="file-leaf" key={source.id} aria-hidden="true">
            <span className="folio-no">
              {project.title} <i>{String(index + 1).padStart(2, '0')}</i>
            </span>
            <strong>{clip(source.title, 54)}</strong>
            <span className="leaf-body">{page}</span>
            <span className="leaf-line">
              {source.format} · Known {dateText(source.known)}
            </span>
          </span>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {source ? source.title + '. ' + page : 'Tideglass cover'}
      </span>
      <div className="file-actions">
        {source && (
          <IconButton label="Previous document" onClick={previous}>
            <ArrowLeft />
          </IconButton>
        )}
        <button className="bare" onClick={() => turn(source ? -1 : 0)} disabled={!sources.length}>
          {source ? (
            <>
              <X />
              Close · {index + 1} of {sources.length} in scope
            </>
          ) : (
            <>
              <BookOpen />
              Look inside
            </>
          )}
        </button>
        {source && (
          <IconButton
            label={index === sources.length - 1 ? 'Back to cover' : 'Next document'}
            onClick={next}
          >
            <ArrowRight />
          </IconButton>
        )}
      </div>
    </div>
  )
}

type Props = { project: Project; start: () => void; browse: () => void }
export function Opening({ project, start, browse }: Props) {
  return (
    <section className="opening" aria-label="Featured case">
      <div className="wrap cover-layout">
        <div className="opening-copy">
          <h1>
            Trace a number
            <br />
            to its <em>source.</em>
          </h1>
          <p className="cover-summary">
            Tracefold answers questions about financial reports and cites the exact lines it uses. Remove a
            document to see if the answer still holds.
          </p>
          <div className="cover-actions">
            <a
              href="#/tideglass/investigate"
              className="btn primary demo-link"
              aria-label="Try demo: Tideglass"
              onClick={(ev) => {
                if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey && ev.button === 0) start()
              }}
            >
              Try demo <ArrowRight />
            </a>
            <button className="bare browse-cases" onClick={browse}>
              Browse cases <ArrowDown />
            </button>
          </div>
        </div>
        <Casebook project={project} />
      </div>
    </section>
  )
}
