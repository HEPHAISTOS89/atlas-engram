import { useMemo, useState } from 'react'
import { ChevronRight, Waypoints } from 'lucide-react'
import { relations, topics, type Hub } from '../engine/relations.ts'
import { useWork } from './workspace.ts'
import { Item } from './common.tsx'

export function Connections() {
  const { focus, e, select } = useWork()
  const [limit, more] = useState(8)
  const items = useMemo(() => topics(e, focus), [e, focus])
  if (!items.length) return null
  return (
    <details className="relations">
      <summary>
        <Waypoints /> Explore connections
      </summary>
      {items.slice(0, limit).map((h) => (
        <HubRow key={h.id} hub={h} onClick={() => select(h.id)} />
      ))}
      {items.length > limit && (
        <button className="text-link" onClick={() => more(limit + 12)}>
          Show more connections
        </button>
      )}
    </details>
  )
}
export function HubRow({ hub, onClick }: { hub: Hub; onClick: () => void }) {
  return (
    <button className="item" onClick={onClick}>
      <span className="item-label">
        {hub.name}
        <small>
          {hub.type} · {hub.docs.size} {hub.docs.size === 1 ? 'record' : 'records'}
        </small>
      </span>
      <ChevronRight className="chev" />
    </button>
  )
}
export function LinkedSources() {
  const { focus, e, select, mode } = useWork()
  const [limit, more] = useState(10)
  const hub = relations(e).hubs.get(focus)
  if (!hub) return null
  const items = [...hub.docs.keys()]
  return (
    <div>
      {hub.type === 'Custodian' && (
        <button className="text-link" onClick={() => mode('people')}>
          Open staff simulation
        </button>
      )}
      <h3>Linked sources</h3>
      {items.slice(0, limit).map((id) => (
        <Item key={id} id={id} e={e} open={select} after={e.byId.get(id)?.known} />
      ))}
      {items.length > limit && (
        <button className="text-link" onClick={() => more(limit + 10)}>
          Show more sources
        </button>
      )}
    </div>
  )
}
