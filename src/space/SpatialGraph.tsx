import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Layers3,
  ArrowLeft,
  Focus,
  Maximize,
  Minus,
  Network,
  Orbit,
  Plus,
  Rotate3d,
  Search,
} from 'lucide-react'
import { clip } from '../engine/model.ts'
import type { GraphProps } from '../ui/Graph.tsx'
import { IconButton } from '../ui/common.tsx'
import { arrange } from './arrangement.ts'
import type { Frame } from './arrangement.ts'
import { Stage, clamp } from './Stage.tsx'
import './instrument.css'

function Labels({
  frame,
  select,
  point,
}: {
  frame: Frame
  select: (id: string) => void
  point: (i: number) => void
}) {
  const { width: w, points } = frame
  const compact = w < 710
  return (
    <>
      {points.map((p, i) => {
        const small = Math.abs(p.x) > 0.4 * w
        const width = compact ? Math.min(142, w * 0.303) : Math.min(178, w * (small ? 0.141 : 0.195))
        const desc =
          p.kind === 'record' &&
          p.state === 'Reported' &&
          !p.lost &&
          (p.label === p.detail || (p.label.length >= 24 && p.label.slice(0, 23) === p.detail.slice(0, 23)))
            ? ''
            : clip(p.detail, 24)
        const label = clip(p.label.replace(/FY20/g, '’'), compact ? 32 : 52)
        return (
          <button
            key={p.id}
            className={
              'space-point map-node ' + p.state + (p.selected ? ' core' : '') + (p.lost ? ' lost' : '')
            }
            style={{ width }}
            title={p.label + ' · ' + clip(p.detail, 120)}
            aria-pressed={p.selected}
            aria-description={p.label + ', ' + clip(p.detail, 80)}
            onPointerEnter={(ev) => {
              if (ev.pointerType === 'mouse') point(i)
            }}
            onPointerLeave={() => point(-1)}
            onFocus={() => point(i)}
            onBlur={() => point(-1)}
            onClick={() => {
              point(-1)
              if (!p.selected) select(p.id)
              else if (matchMedia('(max-width:850px)').matches)
                document.querySelector('.inspector')?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
                })
            }}
          >
            <span aria-hidden="true" className="vertex" />
            <span className="node-caption">
              <b>{label}</b>
              {desc && (!compact || p.selected) && <small>{desc}</small>}
            </span>
          </button>
        )
      })}
    </>
  )
}

// The roving proxy addresses every actual point without putting a 12K-node
// project on the tab path. Pointer hit testing uses the same projected array.
function Picker({
  frame,
  hover,
  point,
  select,
}: {
  frame: Frame
  hover: number
  point: (i: number) => void
  select: (id: string) => void
}) {
  const index = hover >= 0 && hover < frame.points.length ? hover : 0
  const current = frame.points[index]
  if (!current) return null
  return (
    <svg width="100%" height="100%" className="orrery" aria-label="Full evidence graph">
      <g
        tabIndex={0}
        role="button"
        className="space-picker"
        data-index={index}
        aria-label={
          current.label +
          '. ' +
          clip(current.detail, 80) +
          '. Use arrow keys to visit points. Press Enter to inspect.'
        }
        onFocus={() => point(index)}
        onBlur={() => point(-1)}
        onKeyDown={(ev) => {
          const n = frame.points.length
          switch (ev.key) {
            case 'Enter':
            case ' ':
              select(current.id)
              break
            case 'ArrowLeft':
            case 'ArrowUp':
              point((index - 1 + n) % n)
              break
            case 'ArrowRight':
            case 'ArrowDown':
              point((index + 1) % n)
              break
            case 'Home':
              point(0)
              break
            case 'End':
              point(n - 1)
              break
            default:
              return
          }
          ev.preventDefault()
        }}
        onClick={() => select(current.id)}
      >
        <circle r={Math.max(14, current.size * 1.72)} fill="transparent" />
      </g>
    </svg>
  )
}

type Props = GraphProps & { flat: () => void; failed: () => void }
export function SpatialGraph({
  initialLayers,
  base,
  e,
  focus,
  root,
  goBack,
  find,
  select,
  flat,
  failed,
}: Props) {
  const [mode, switchView] = useState<'trace' | 'universe' | 'plate'>(initialLayers ? 'plate' : 'trace')
  const wide = mode !== 'trace'
  const [filtered, filter] = useState(false)
  const hasText = useMemo(
    () =>
      base.nodes.size > 520 &&
      [...base.nodes].some(([id]) => id.startsWith('t:') && id !== focus && !base.downstream.has(id)),
    [base, focus],
  )
  const fieldsOnly = hasText && filtered
  const [hover, point] = useState(-1)
  const [size, resize] = useState({ width: 0, height: 0 })
  const [zoom, scale] = useState(1)
  const [reset, recenter] = useState(0)
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) resize({ width, height })
    })
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])
  const frame = useMemo(
    () => arrange(base, e, focus, mode, size.width, size.height, fieldsOnly),
    [base, e, focus, mode, size, fieldsOnly],
  )
  const canLabel = wide && frame.width > 650 && frame.points.length <= 520
  const active = useMemo(
    () => (canLabel ? frame.points.findIndex((p) => p.selected) : -1),
    [frame, canLabel],
  )
  const preview = wide && frame.points[hover]
  const caption = frame.points[preview ? hover : active]
  const max = wide ? 7.5 : 3
  const rescale = (v: number) => scale(clamp(v, 0.68, max))
  function fit() {
    recenter((x) => x + 1)
    scale(1)
    point(-1)
  }
  useEffect(fit, [focus, mode, fieldsOnly])
  useEffect(() => filter(false), [focus])
  useEffect(() => point(-1), [frame])
  const choose = (id: string) => {
    switchView('trace')
    select(id)
  }
  const names = useMemo(
    () => new Set(frame.points.map((p) => (p.lost ? 'Unavailable' : p.assumed ? 'Assumed' : p.state))),
    [frame],
  )
  const count = base.nodes.size + base.available.length
  return (
    <div className="graph spatial" role="region" aria-label="Interactive evidence map">
      <div className="graph-top">
        <div className="toolset">
          <IconButton label="Previous point" onClick={goBack} disabled={!goBack}>
            <ArrowLeft />
          </IconButton>
          <IconButton
            label="Center on finding"
            disabled={!root || root === focus}
            onClick={() => choose(root)}
          >
            <Focus />
          </IconButton>
          <IconButton label="Find a point" onClick={find}>
            <Search />
          </IconButton>
        </div>
        <div className="toolset">
          <button className="bare mode-button" onClick={flat} aria-label="Switch to 2D">
            2D
          </button>
          {count > 0 && (
            <button
              className="bare layers-view"
              title="Arrange by evidence type"
              aria-label="Layers"
              aria-pressed={mode === 'plate'}
              onClick={() => switchView(mode === 'plate' ? 'universe' : 'plate')}
            >
              <Layers3 />
              <span>Layers</span>
            </button>
          )}
          {count > 0 && (
            <button
              className="bare find-in-map"
              aria-pressed={wide}
              onClick={() => switchView(wide ? 'trace' : 'universe')}
            >
              {wide ? (
                <>
                  <Network /> Focus map
                </>
              ) : (
                <>
                  <Orbit /> Whole graph
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <div className="graph-canvas" ref={host}>
        {wide && hasText && (
          <button
            className="orbit-filter"
            aria-pressed={fieldsOnly}
            onClick={() => filter(!filtered)}
            title="Toggle standalone text excerpts. Calculations and their inputs stay visible."
          >
            {fieldsOnly ? 'Show passages' : 'Hide passages'}
            <span>{frame.points.length.toLocaleString('en-US')} points</span>
          </button>
        )}
        {size.width > 0 && (
          <Stage
            frame={frame}
            hover={hover}
            point={point}
            failed={failed}
            zoom={zoom}
            rescale={rescale}
            reset={reset}
            label="Three-dimensional evidence map. Drag or use arrows to rotate. Hold Shift to pan. Plus or minus or Alt-wheel zooms. Home resets."
            select={wide ? choose : undefined}
          >
            {frame.shelves?.map((s) => (
              <span className="shelf-label" key={s.name}>
                {s.name} <b>{s.count}</b>
              </span>
            ))}
            {canLabel && (
              <span className="layer-caption" aria-hidden="true" data-index={preview ? hover : active}>
                <span>{caption && clip(caption.label, 30)}</span>
              </span>
            )}
            {wide ? (
              <Picker frame={frame} hover={hover} select={choose} point={point} />
            ) : (
              <Labels frame={frame} select={choose} point={point} />
            )}
          </Stage>
        )}
        {wide && (
          <div className="orbit-note" aria-live="polite">
            {preview ? (
              <>
                <span className="repeat-name">
                  <b>{clip(preview.label, 60)}</b>
                  {!preview.detail.startsWith(preview.label) && ' · '}
                </span>
                {!preview.detail.startsWith(preview.label) && clip(preview.detail, 42)}
              </>
            ) : mode === 'plate' ? (
              <span className="shelf-counts">
                {frame.shelves?.map((s) => s.count + ' ' + s.name.toLowerCase()).join(' · ')}
              </span>
            ) : (
              <>Sources in disclosure order</>
            )}
          </div>
        )}
      </div>
      <div className="graph-bottom">
        <div className="spatial-key">
          {names.has('Source') && (
            <span>
              <i className={wide ? 'swatch rim' : 'swatch source'} />
              Source
            </span>
          )}
          {names.has('Reported') && (
            <span>
              <i className="swatch" />
              Reported
            </span>
          )}
          {names.has('Derived') && (
            <span>
              <i className="swatch math" />
              Derived
            </span>
          )}
          {names.has('Conflict') && (
            <span>
              <i className="swatch conflict" />
              Conflict
            </span>
          )}
          {names.has('Assumed') && (
            <span>
              <i className="swatch assumed" />
              Assumed
            </span>
          )}
          {names.has('Unavailable') && (
            <span>
              <i className="swatch lost" />
              Unavailable
            </span>
          )}
          {names.has('Unknown') && (
            <span>
              <i className="swatch missing" />
              Unknown
            </span>
          )}
        </div>
        <span className="drag-hint">
          <Rotate3d />
          Drag to turn
        </span>
        <div className="toolset zoom">
          <IconButton label="Zoom out" disabled={zoom <= 0.68} onClick={() => rescale(zoom / 1.25)}>
            <Minus />
          </IconButton>
          <button className="bare" onClick={fit} title="Reset view">
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label="Zoom in" disabled={zoom >= max} onClick={() => rescale(zoom * 1.25)}>
            <Plus />
          </IconButton>
          <IconButton label="Fit map" onClick={fit}>
            <Maximize />
          </IconButton>
        </div>
      </div>
    </div>
  )
}
