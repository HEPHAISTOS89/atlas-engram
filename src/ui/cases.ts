import { worlds as library } from '../engine/library.ts'
import { linkSeries } from '../engine/experiments.ts'
import { makeProject } from '../engine/model.ts'
import { parseCollection } from '../engine/collection.ts'
import filings from '../../research/chain.atlas.json'

export const exampleQuestion = 'What was the FY2025 revenue of the ultimate parent of Tideglass?'
export const exampleFiles = () => parseCollection(JSON.stringify(filings))
const docs = exampleFiles().map((doc, i) => ({
  ...doc,
  id: 'd:tideglass-' + i,
  origin: 'Synthetic' as const,
}))
// A shortcut to the same raw collection used by the importer, never a stored answer.
export const worlds = [
  ...library,
  linkSeries({
    ...makeProject('tideglass', 'Tideglass', exampleQuestion),
    docs,
    origin: 'Synthetic',
    domain: 'Ownership',
    focus: docs[0].id,
    tips: ['Who is the direct parent of Tideglass?', 'Who ultimately owns Tideglass as of 2024-12-31?'],
  }),
]
