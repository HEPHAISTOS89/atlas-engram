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

// Pure parser, never mount imported nodes or request their links. Use an
// explicit stack to keep malformed, deeply nested documents off the call stack.
export function flattenHtml(html: string) {
  if (html.length > 12 * 1024 * 1024) throw Error('HTML import exceeds 12 MiB.')
  const out: string[] = []
  const stack: (Ast | string)[] = [parse(html)]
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
    if (line) out.push(line)
    buf = ''
  }
  while (stack.length) {
    const node = stack.pop()!
    if (typeof node === 'string') {
      if (node === 'tr') inRow--
      if (node === 'table' && current) {
        if (!current.ambiguous && current.amounts >= 2 && current.scales.size === 1)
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
    if (omit.has(name)) continue
    if (
      'attrs' in node &&
      node.attrs.some(
        (a) =>
          a.name === 'hidden' ||
          (a.name === 'style' && /display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.value)),
      )
    )
      continue
    if (name === 'table' && !inRow) {
      flush()
      current = { marker: out.length, scales: new Set(), amounts: 0, ambiguous: false }
      out.push('Table ' + ++table)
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
