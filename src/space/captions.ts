import type { Frame } from './arrangement.ts'
import type { Coordinates } from './atelier.ts'

type Box = { x: number; y: number; w: number; h: number }
type Caption = { button: HTMLElement; label: HTMLElement; w: number; h: number }
const collides = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < a.w + b.w + 1 && Math.abs(a.y - b.y) < a.h + b.h + 1

export function measure(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>('.space-point'), (button) => {
    const label = button.querySelector<HTMLElement>('.node-caption')!
    return { button, label, w: label.offsetWidth / 2, h: label.offsetHeight / 2 }
  })
}

// Captions remain upright at a fixed text size. Try a clear slot below,
// then above. In tight poses reserve the slot for the user's current point;
// a hidden caption can still be focused and opened by keyboard.
export function annotate(
  captions: Caption[],
  frame: Frame,
  positions: Coordinates[],
  scale: number,
  active: number,
  adjacent: Set<number>,
) {
  if (!captions.length) return
  const compact = frame.width < 710
  const boxes = positions.map(({ x, y }, i) => {
    const node = frame.points[i]
    const r = Math.max(compact ? 12 : 16, node.size * (node.selected ? 1.5 : 1.08) * scale)
    return { x, y, w: r, h: r }
  })
  const order = captions.map((_, i) => i)
  if (active > 0) order.unshift(...order.splice(active, 1))
  for (const i of order) {
    const { x, y, z } = positions[i]
    const { button, label, w, h } = captions[i]
    const node = frame.points[i]
    const offset = (node.selected ? (compact ? 32 : 46) : compact ? 14 : 20) * Math.max(0.88, scale)
    const center = Math.max(w + 2, Math.min(x, frame.width - w - 2))
    const slots = [y + h + offset, y - h - offset]
      .map((ty) => ({ x: center, y: ty, w, h }))
      .filter((b) => b.y - b.h >= 0 && b.y + b.h <= frame.height)
    let slot = slots.find((b) => !boxes.some((a) => collides(a, b)))
    if (!slot && (i === active || (node.selected && active === -1))) slot = slots[0]
    if (Math.abs(center - x) > w) slot = undefined
    button.style.transform =
      'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-50%,-50%)'
    button.style.zIndex = String(active === i ? 9000 : Math.round(2000 + z))
    button.classList.toggle('soften', active !== -1 && !adjacent.has(i))
    button.classList.toggle('declutter', !slot)
    if (slot) {
      label.style.transform =
        'translate(' + (slot.x - x).toFixed(2) + 'px,' + (slot.y - y - h).toFixed(2) + 'px)'
      boxes.push(slot)
    }
  }
}
