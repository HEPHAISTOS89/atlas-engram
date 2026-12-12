import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Focus, Maximize, Minus, Plus, Orbit, Network } from 'lucide-react'
import { present } from '../engine/evidence.ts'
import { clip } from '../engine/model.ts'
import type { Evaluation, Status } from '../engine/model.ts'
import { emblems, IconButton, State } from './common.tsx'
import { Orrery } from './Orrery.tsx'
import { layout } from './graphLayout.ts'
import { SpatialGraph } from '../space/SpatialGraph.tsx'

export type GraphProps = {
  e: Evaluation
  base: Evaluation
  focus: string
  root: string
  select: (id: string) => void
  goBack?: () => void
  find: () => void
}
const initial = { scale: 1, x: 0, y: 0 }
const titleFor = (s: string, n: number) => clip(s.replace(' FY20', ' ’'), n)
const valueFor = (v: string) =>
  v.replace(/^(-?\d+[.]\d{3,})(%| pp)$/, (_, a, b) => Number(a).toFixed(2) + b)

export function Graph(props: GraphProps) {
  const [mode, change] = useState<'spatial' | 'flat' | 'unavailable'>('spatial')
  if (mode === 'spatial')
    return <SpatialGraph {...props} flat={() => change('flat')} failed={() => change('unavailable')} />
  return <FlatGraph {...props} unavailable={mode === 'unavailable'} spatial={() => change('spatial')} />
}

function FlatGraph({
  e,
  base,
  focus,
  root,
  select,
  goBack,
  find,
  spatial,
  unavailable,
}: GraphProps & { spatial: () => void; unavailable: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ w: 880, h: 530 })
  const [{ scale, x, y }, update] = useState(initial)
  const drag = useRef<{ sx: number; sy: number } | null>(null)
  const [hover, hovering] = useState<string | undefined>()
  const [wide, toggle] = useState(false)
  const total = base.nodes.size + base.available.length
  const whole = wide && total <= 150
  const [touch, touching] = useState(false)
  const compact = size.w < 710,
    short = size.h < 452
  const { placed, edges } = useMemo(
    () => layout(base, focus, compact, short),
    [base, focus, compact, short],
  )
  const neighbors = new Set(
    hover
      ? edges.filter((k) => k.from.id === hover || k.to.id === hover).flatMap((k) => [k.from.id, k.to.id])
      : [],
  )
  useLayoutEffect(() => {
    const ob = new ResizeObserver((entries) => {
      const { width: w, height: h } = entries[0].contentRect
      if (w && h) resize({ w, h })
    })
    ob.observe(host.current!)
    return () => ob.disconnect()
  }, [])
  useLayoutEffect(() => {
    update(initial)
    hovering(undefined)
  }, [focus])
  function zoom(factor: number) {
    update({ scale: Math.min(2.8, Math.max(0.75, scale * factor)), x, y })
  }
  const center = [size.w * 0.5, size.h * (compact ? 0.47 : 0.46)]
  const ring = Math.min(size.w * 0.25, size.h * 0.38)
  const lost = (id: string) =>
    (base.nodes.get(id)?.value != null &&
      e.nodes.get(id)?.value == null &&
      e.nodes.get(id)?.status !== 'Conflict') ||
    (e.byId.has(id) && e.state.get(id) !== 'Available')
  return (
    <div className="graph" role="region" aria-label="Interactive evidence map">
      <div className="graph-top">
        <div className="toolset">
          <IconButton label="Previous point" onClick={goBack} disabled={!goBack}>
            <ArrowLeft />
          </IconButton>
          <IconButton
            label="Center on finding"
            disabled={!root || root === focus}
            onClick={() => select(root)}
          >
            <Focus />
          </IconButton>
          <button className="bare map-count" onClick={find}>
            {total
              ? whole
                ? total + ' points'
                : placed.length + ' of ' + total + ' points'
              : 'Archive only'}{' '}
            <ArrowUpRight />
          </button>
        </div>
        <div className="toolset">
          {unavailable ? (
            <small className="flat-notice" role="status" title="3D unavailable in this browser">
              2D view
            </small>
          ) : (
            <button className="bare mode-button" onClick={spatial} aria-label="Switch to 3D">
              3D
            </button>
          )}
          {total <= 150 && (whole || total > placed.length) && (
            <button
              className="bare find-in-map"
              aria-pressed={whole}
              onClick={() => {
                toggle(!whole)
                update(initial)
              }}
            >
              {whole ? (
                <>
                  <Network />
                  Focus map
                </>
              ) : (
                <>
                  <Orbit />
                  Whole graph
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <div
        className="graph-canvas"
        ref={host}
        style={{ cursor: touch ? 'grabbing' : 'grab', touchAction: scale === 1 ? 'pan-y' : 'none' }}
        onPointerDown={(ev) => {
          if ((ev.target as Element).closest('button,[role=button]')) return
          drag.current = { sx: ev.clientX - x, sy: ev.clientY - y }
          ev.currentTarget.setPointerCapture(ev.pointerId)
          touching(true)
        }}
        onPointerMove={(ev) => {
          const d = drag.current
          if (!d) return
          const bound = (v: number, n: number) => Math.min(0.66 * n * scale, Math.max(-0.66 * n * scale, v))
          update({ scale, x: bound(ev.clientX - d.sx, size.w), y: bound(ev.clientY - d.sy, size.h) })
        }}
        onLostPointerCapture={() => {
          drag.current = null
          touching(false)
        }}
      >
        <div
          className="plot"
          style={{
            transform: 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')',
            transition: touch ? 'none' : '',
          }}
        >
          {whole ? (
            <Orrery
              base={base}
              e={e}
              focus={focus}
              select={(id) => {
                toggle(false)
                select(id)
                update(initial)
              }}
              width={size.w}
              height={size.h}
            />
          ) : (
            <>
              <svg width="100%" height="100%" className="edges" aria-hidden="true">
                <g transform={'translate(' + center.join(' ') + ')'} fill="none" stroke="#b6c2cd">
                  <ellipse
                    rx={size.w * (compact ? 0.33 : 0.3)}
                    ry={size.h * (compact ? 0.33 : 0.36)}
                    opacity=".59"
                    strokeDasharray="2 5"
                  />
                  {!compact && <ellipse rx={size.w * 0.44} ry={size.h * 0.415} opacity=".32" />}
                  <circle r={ring} opacity=".30" />
                  <circle r={ring * 0.65} strokeDasharray="2 5" opacity=".64" />
                  <circle r={ring * 0.62} opacity=".5" />
                  {Array.from({ length: 72 }, (_, i) => (
                    <path
                      key={i}
                      d={'M ' + ring + ' 0h' + (i % 6 === 0 ? 7 : 3)}
                      opacity=".68"
                      transform={'rotate(' + i * 5 + ')'}
                    />
                  ))}
                </g>
                {edges.map(({ from: a, to: b, id }) => {
                  const x1 = (size.w * a.x) / 100,
                    y1 = (size.h * a.y) / 100,
                    x2 = (size.w * b.x) / 100,
                    y2 = (size.h * b.y) / 100
                  const bend =
                    Math.abs(x1 - x2) > size.w * 0.52 || Math.abs(y1 - y2) > size.h * 0.51 ? 0.22 : 0.075
                  const mx = (x1 + x2) / 2 - (y2 - y1) * bend,
                    my = (y1 + y2) / 2 + (x2 - x1) * bend
                  const focusEdge = hover && (a.id === hover || b.id === hover)
                  const broken =
                    lost(a.id) ||
                    lost(b.id) ||
                    e.nodes.get(a.id)?.status === 'Conflict' ||
                    e.nodes.get(b.id)?.status === 'Conflict'
                  const assumed =
                    (e.byId.has(a.id) || e.byId.has(b.id)) &&
                    [a, b].some(({ id }) => e.nodes.get(id)?.hypothetical)
                  const unknown = [a, b].some(({ id }) => e.nodes.get(id)?.status === 'Unknown')
                  const primary = a.depth === 0 || b.depth === 0
                  return (
                    <path
                      key={id}
                      d={'M' + x1 + ' ' + y1 + ' Q' + mx + ' ' + my + ' ' + x2 + ' ' + y2}
                      fill="none"
                      stroke={
                        broken
                          ? '#b33d28'
                          : assumed
                            ? '#986124'
                            : unknown
                              ? '#697687'
                              : focusEdge || primary
                                ? '#164aa7'
                                : '#6989b6'
                      }
                      strokeDasharray={broken || unknown || assumed ? '5 5' : undefined}
                      strokeWidth={focusEdge ? 2.5 : primary ? 1.8 : 1.25}
                      opacity={hover && !focusEdge ? 0.21 : primary || focusEdge ? 0.88 : 0.69}
                    />
                  )
                })}
              </svg>
              {placed.map((point) => {
                const id = point.id,
                  f = e.nodes.get(id),
                  doc = base.byId.get(id),
                  center = point.index === 0
                const label = f?.label || doc?.title || base.nodes.get(id)?.label || 'Missing'
                const stat = f?.status || (doc ? 'Source' : 'Unknown')
                const Icon = emblems[stat]
                const isLost = lost(id)
                const prefix = f?.hypothetical
                  ? !f.rule && f.status === 'Derived'
                    ? 'Assumed · '
                    : 'Simulated · '
                  : ''
                const val = isLost
                  ? base.nodes.get(id)?.rule
                    ? 'Unknown'
                    : 'Unavailable'
                  : f
                    ? prefix + present(f, true)
                    : doc?.format || ''
                const width = compact
                  ? Math.min(138, size.w * 0.302)
                  : Math.min(point.index >= 9 ? 115 : 164, size.w * (point.index >= 9 ? 0.142 : 0.2))
                return (
                  <button
                    key={id}
                    title={label + ' · ' + clip(val, 80)}
                    aria-description={label + ', ' + clip(val, 80)}
                    aria-pressed={center}
                    className={
                      'map-node ' +
                      stat +
                      (center ? ' core' : '') +
                      (isLost ? ' lost' : '') +
                      (hover && !neighbors.has(id) && hover !== id ? ' soften' : '')
                    }
                    style={{ top: point.y + '%', left: point.x + '%', width }}
                    onPointerEnter={(ev) => {
                      if (ev.pointerType === 'mouse') hovering(id)
                    }}
                    onPointerLeave={() => hovering(undefined)}
                    onFocus={() => hovering(id)}
                    onBlur={() => hovering(undefined)}
                    onClick={() => {
                      if (center && matchMedia('(max-width: 850px)').matches)
                        document.querySelector('.inspector')?.scrollIntoView({
                          behavior: matchMedia('(prefers-reduced-motion:reduce)').matches
                            ? 'instant'
                            : 'smooth',
                        })
                      else if (!center) select(id)
                    }}
                  >
                    <span className="vertex">
                      <Icon />
                    </span>
                    <span className="node-caption">
                      <b>{titleFor(label, compact ? 29 : 42)}</b>
                      {(!compact || center) && <small>{clip(valueFor(val), 18)}</small>}
                    </span>
                  </button>
                )
              })}
            </>
          )}
        </div>
      </div>
      <div className="graph-bottom">
        <div className="key">
          {(['Derived', 'Reported', 'Source', 'Conflict', 'Unknown'] as Array<Status | 'Source'>)
            .filter(
              (s) =>
                s === 'Source' ||
                (whole
                  ? [...e.nodes.values()].some((p) => p.status === s)
                  : placed.some((p) => e.nodes.get(p.id)?.status === s)),
            )
            .map((s) => (
              <State status={s} key={s} />
            ))}
        </div>
        <div className="toolset zoom">
          <IconButton label="Zoom out" disabled={scale <= 0.75} onClick={() => zoom(1 / 1.25)}>
            <Minus />
          </IconButton>
          <button className="bare" onClick={() => update(initial)}>
            {Math.round(scale * 100)}%
          </button>
          <IconButton label="Zoom in" disabled={scale >= 2.8} onClick={() => zoom(1.25)}>
            <Plus />
          </IconButton>
          <IconButton label="Fit map" onClick={() => update(initial)}>
            <Maximize />
          </IconButton>
        </div>
      </div>
    </div>
  )
}
