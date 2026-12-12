import { temporalQuestion } from '../engine/analysis/paths.ts'
import type { Project, Run } from '../engine/model.ts'

// This second plan is for related prose, *not* a way around a conflict,
// missing financial period, or an attribution check. Only cited snippets
// are read; no question, embeddings or excerpts are sent over the network.
export function readingJob(p: Project, r: Run) {
  if (
    r.status !== 'Matches' ||
    r.hypothesis ||
    r.formula ||
    !r.cited.length ||
    r.report?.some((s) => s.kind !== 'quote')
  )
    return
  const question = temporalQuestion(r.scope, r.question).text
  if (
    !/^(?:who|where|which|when|why|how|what)\b/i.test(question) ||
    /\b(?:contradictions?|conflicts?|disputed|true|false|growth|ratio|percent|increase|decrease|sum|divide|subtract|compare|total|average|faster|revenue|sales|spending|margin|earnings|R&D|income|profit|CAGR)\b/i.test(
      question,
    )
  )
    return
  const items = r.cited
    .flatMap((ref) => {
      const x = p.docs.find((d) => d.id === ref.doc)?.entries[ref.index]
      return x?.prose ? [{ ref, quote: x.quote }] : []
    })
    .slice(0, 6)
  return items.length ? { items, question } : undefined
}
