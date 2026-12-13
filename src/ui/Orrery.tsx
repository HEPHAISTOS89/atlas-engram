import { useMemo, useState } from 'react'
import { clip, dateText } from '../engine/model.ts'
import type { Evaluation } from '../engine/model.ts'
import { linked, present } from '../engine/evidence.ts'
import { overview } from './graphLayout.ts'

type Props = {
  e: Evaluation
  base: Evaluation
  focus: string
  select: (id: string) => void
  width: number
  height: number
}
export function Orrery({ e, base, focus, select, width: w, height: h }: Props) {
  const points = useMemo(() => overview(base), [base])
  const [hover, set] = useState<string>()
  const current = hover || focus
  const connected = new Set([current, ...linked(base, current)])
  const compact = w < 620
  const R = Math.min((h - 99) / 2, w * (compact ? 0.402 : 0.28))
  const Rx = Math.max(R, Math.min(R * 1.48, w * 0.397)),
    Ry = R
  const cx = w / 2,
    cy = h / 2
  const positions = new Map(
    points.map((p) => [
      p.id,
      { ...p, x: Rx * p.radius * Math.cos(p.angle) + cx, y: Ry * p.radius * Math.sin(p.angle) + cy },
    ]),
  )
  const f = e.nodes.get(current),
    doc = base.byId.get(current)
  const name = (id: string) => base.nodes.get(id)?.label || base.byId.get(id)?.title || 'Missing'
  function color(id: string) {
    const n = e.nodes.get(id)
    if (n?.status === 'Conflict' || (e.byId.has(id) && e.state.get(id) !== 'Available')) return '#ac3825'
    if (n?.status === 'Unknown' || (!n && !e.byId.has(id))) return '#727b87'
    if (e.byId.has(id)) return '#182e29'
    return '#076552'
  }
  return (
    <>
      <svg width="100%" height="100%" className="orrery" aria-label="Full evidence graph">
        {[0.36, 0.56, 0.72, 0.86, 1, 1.065].map((k) => (
          <ellipse
            key={k}
            cx={cx}
            cy={cy}
            rx={Rx * k}
            ry={Ry * k}
            fill="none"
            stroke="#89afa5"
            strokeWidth=".8"
            opacity=".53"
            strokeDasharray={k === 0.56 || k === 0.86 ? '2 4' : ''}
          />
        ))}
        {Array.from({ length: 120 }, (_, i) => {
          const x = Math.cos((i * Math.PI) / 60),
            y = Math.sin((i * Math.PI) / 60),
            d = i % 5 === 0 ? 1.1 : 1.08
          return (
            <path
              key={i}
              d={
                'M' +
                (cx + Rx * 1.065 * x) +
                ' ' +
                (cy + Ry * 1.065 * y) +
                ' L' +
                (cx + Rx * d * x) +
                ' ' +
                (cy + Ry * d * y)
              }
              stroke="#80a79e"
              strokeWidth=".7"
            />
          )
        })}
        {[...positions.values()].map((a) =>
          linked(base, a.id).map((id) => {
            const b = positions.get(id)
            if (!b || a.id >= id) return null
            const related = current === a.id || current === b.id
            return (
              <path
                key={a.id + ' ' + id}
                fill="none"
                stroke={color(a.id)}
                opacity={related ? 0.93 : hover ? 0.12 : 0.34}
                strokeWidth={related ? 2 : 1.15}
                d={
                  'M' +
                  a.x +
                  ' ' +
                  a.y +
                  ' Q' +
                  ((a.x + b.x) * 0.39 + cx * 0.22) +
                  ' ' +
                  ((a.y + b.y) * 0.39 + cy * 0.22) +
                  ' ' +
                  b.x +
                  ' ' +
                  b.y
                }
              />
            )
          }),
        )}
        {[...positions.values()].map((p) => {
          const size = p.kind === 'Source' ? 9 : p.kind === 'Input' ? 4 : 5
          const r = (size + (p.id === current ? 3 : 0)) * (compact ? 0.78 : 1)
          const active = connected.has(p.id)
          return (
            <g
              key={p.id}
              aria-label={name(p.id)}
              role="button"
              tabIndex={0}
              transform={'translate(' + p.x + ' ' + p.y + ')'}
              style={{ cursor: 'pointer' }}
              opacity={!hover || active ? 1 : 0.48}
              onClick={() => select(p.id)}
              onMouseEnter={() => set(p.id)}
              onMouseLeave={() => set(undefined)}
              onFocus={() => set(p.id)}
              onBlur={() => set(undefined)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault()
                  select(p.id)
                }
              }}
            >
              <title>{name(p.id)}</title>
              <circle r={Math.max(8, r + 4)} fill="transparent" />
              {active && <circle r={r + 3} fill="none" stroke={color(p.id)} />}
              {p.kind === 'Formula' ? (
                <rect
                  x={-r}
                  y={-r}
                  width={r * 2}
                  height={r * 2}
                  fill={color(p.id)}
                  stroke="var(--paper)"
                  transform="rotate(45)"
                  rx="1"
                />
              ) : (
                <circle r={r} fill={color(p.id)} stroke="var(--paper)" strokeWidth="1.3" />
              )}
              {p.kind === 'Source' && <circle r={r * 0.35} fill="var(--paper)" />}
              {p.kind === 'Source' && !compact && base.available.length < 10 && (
                <text
                  textAnchor="middle"
                  y={p.y > cy ? 28 : -18}
                  stroke="var(--paper)"
                  strokeWidth={5}
                  paintOrder="stroke"
                  fontWeight="550"
                  fill="var(--ink)"
                  fontSize="13"
                >
                  {clip(name(p.id), 20)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <div className="hover-caption" aria-live="polite" style={{ maxWidth: Rx * 0.51 }}>
        {clip(name(current), 45)}
        <span>
          {doc
            ? e.state.get(current) === 'Available'
              ? dateText(doc.known)
              : e.state.get(current)
            : f
              ? clip(present(f, true), 22)
              : 'Unavailable'}
        </span>
      </div>
    </>
  )
}
