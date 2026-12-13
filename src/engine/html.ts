import { parse, type DefaultTreeAdapterMap } from 'parse5'
type Ast = DefaultTreeAdapterMap['node']
const omit = new Set([
  'script',
  'template',
  'style',
  'noscript',
  'head',
  'nav',
  'iframe',
  'svg',
  'footer',
  'object',
  'input',
  'label',
  'button',
  'select',
  'textarea',
  'audio',
  'video',
  'ix:hidden',
  'ix:header',
])
const sections = new Set([
  'p',
  'li',
  'article',
  'section',
  'main',
  'div',
  'br',
  'tr',
  'blockquote',
  'address',
  'body',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
])
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

function ignored(node: Ast) {
  return (
    omit.has(node.nodeName) ||
    ('attrs' in node &&
      node.attrs.some(
        (a) =>
          a.name === 'hidden' ||
          (a.name === 'style' && /display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.value)) ||
          (a.name === 'role' && /^(navigation|search)$/i.test(a.value)),
      ))
  )
}

// A release published in February may include the site's October news feed.
// Keep forecasts in the release. Never guess based on a year in the text.
// Refuse to discard a second report or a disjoint financial table silently.
function reportBody(root: Ast) {
  let main: Ast | undefined,
    count = 0,
    outsideTable = false
  const stack: Ast[] = [root]
  while (stack.length) {
    const n = stack.pop()!
    if (++count > 350000) throw Error('Too many HTML nodes. Use a smaller excerpt.')
    if (ignored(n) || !('childNodes' in n)) continue
    if (
      n.nodeName === 'main' ||
      ('attrs' in n && n.attrs.some((a) => a.name === 'role' && a.value.toLowerCase() === 'main'))
    ) {
      if (main) throw Error('Multiple main sections. Import one article at a time.')
      main = n
      continue
    }
    if (n.nodeName === 'table') outsideTable = true
    for (const child of n.childNodes) stack.push(child)
  }
  if (main && outsideTable)
    throw Error('A table falls outside the main report. Import the complete filing or separate the table.')
  return main || root
}

// Suppress only an entire labelled list of links. A paragraph containing
// links or a financial note with the same heading is still evidence.
function linkRail(node: Ast) {
  if (!('childNodes' in node) || !['section', 'aside', 'div'].includes(node.nodeName)) return false
  const elements = node.childNodes.filter(
    (c) => c.nodeName !== '#comment' && !(c.nodeName === '#text' && 'value' in c && !c.value.trim()),
  )
  if (elements.length !== 2) return false
  const [head, list] = elements
  if (!/^h[1-6]$|^p$/.test(head.nodeName) || !('childNodes' in head) || head.childNodes.length !== 1)
    return false
  const label = head.childNodes[0]
  if (
    !('value' in label) ||
    !/^(?:read more|related (?:articles|news|stories)|latest (?:news|posts))[:.]?$/i.test(
      normalize(label.value),
    )
  )
    return false
  if (!['ol', 'ul'].includes(list.nodeName) || !('childNodes' in list)) return false
  let links = 0
  for (const item of list.childNodes) {
    if ('value' in item && !item.value.trim()) continue
    if (item.nodeName !== 'li' || !('childNodes' in item)) return false
    for (const child of item.childNodes) {
      if ('value' in child && !child.value.trim()) continue
      if (child.nodeName !== 'a') return false
      links++
    }
  }
  return links > 0
}

// Pure parser, never mount imported nodes or request their links. Use an
// explicit stack to keep malformed, deeply nested documents off the call stack.
export function flattenHtml(html: string) {
  if (html.length > 12 * 1024 * 1024) throw Error('HTML import exceeds 12 MiB.')
  const out: string[] = []
  const root = parse(html),
    main = reportBody(root)
  // Keep blank lines for redacted navigation so a stored citation never
  // points to a different row after upgrading the reader. Keep no sidebar
  // text (including table headings) in the returned source.
  let visible = main === root
  const stack: (Ast | string)[] = [root]
  // Monetary iXBRL numbers carry a scale even when a visual unit note
  // is missing from the table. Use only consistent currency-tagged facts.
  // Ignore mixed scale tables, indexed ratios, share counts and EPS.
  let current: { marker: number; scales: Set<string>; amounts: number; ambiguous: boolean } | undefined
  let buf = '',
    inRow = 0,
    table = 0,
    items = 0
  function flush() {
    const line = normalize(buf)
    if (line) out.push(visible ? line : '')
    buf = ''
  }
  while (stack.length) {
    const node = stack.pop()!
    if (typeof node === 'string') {
      if (node === '@outside' || node === '@inside') {
        flush()
        visible = node === '@inside'
        continue
      }
      if (node === 'tr') inRow--
      if (node === 'table' && current) {
        if (visible && !current.ambiguous && current.amounts >= 2 && current.scales.size === 1)
          out[current.marker] += ' · iXBRL ' + [...current.scales][0]
        current = undefined
      }
      if (!inRow) flush()
      continue
    }
    if (++items > 350000) throw Error('Too many HTML nodes. Use a smaller excerpt.')
    if ('value' in node && node.nodeName === '#text') {
      buf += node.value
      continue
    }
    if (!('childNodes' in node)) continue
    const name = node.nodeName
    if (ignored(node)) continue
    if (node === main && main !== root) {
      flush()
      visible = true
      stack.push('@outside')
    }
    if (visible && !inRow && linkRail(node)) {
      flush()
      visible = false
      stack.push('@inside')
    }
    if (name === 'table' && !inRow) {
      flush()
      current = { marker: out.length, scales: new Set(), amounts: 0, ambiguous: false }
      table++
      out.push(visible ? 'Table ' + table : '')
      stack.push('table')
    }
    if (name === 'ix:nonfraction' && current && 'attrs' in node && inRow) {
      const fields = Object.fromEntries(node.attrs.map((a) => [a.name.toLowerCase(), a.value]))
      const unit = (fields.unitref || '').toUpperCase()
      if (/^(?:USD|EUR|GBP|CAD|AUD)$/.test(unit)) {
        const suffix = ({ 3: 'thousands', 6: 'millions', 9: 'billions' } as Record<string, string>)[
          fields.scale || '0'
        ]
        if (!suffix) current.ambiguous = true
        else {
          current.scales.add(unit + ' ' + suffix)
          current.amounts++
        }
      }
    }
    if (name === 'td' || name === 'th') buf += ' '
    if (sections.has(name)) {
      if (!inRow) flush()
      else if (name === 'br') buf += ' '
      if (name === 'tr') inRow++
      stack.push(name)
    }
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i])
  }
  flush()
  return out.join('\n')
}
