import { key, makeProject, uid, type Project, type Rule, type Source } from './model.ts'

// Deterministic stress world. Each record has one primary custodian, 36 per
// team also have a backup, and every eighth can be retrieved from another site.
// Program survival is a conjunction, not an estimate of employees' skills.
export function directory(): Project {
  const teams: Record<string, string[]> = {}
  const docs: Source[] = [],
    rules: Rule[] = []
  const unit = ['Archive', 'Studio', 'Analysis', 'Operations', 'Distribution']
  const regions = [
    'Andes',
    'Boreal',
    'Coastal',
    'Delta',
    'Estuary',
    'Foothill',
    'Gulf',
    'Highland',
    'Island',
    'Lake',
  ]
  const topics = [
    'Requirements',
    'Prototype',
    'Audit',
    'Reference',
    'Operations',
    'Contracts',
    'Review',
    'Handbook',
  ]
  const names = regions.flatMap((place) => unit.map((team) => place + ' ' + team))
  names.forEach((name, i) => {
    teams[name] = Array.from(
      { length: 100 },
      (_, j) => 'Member ' + String(i * 100 + j + 1).padStart(4, '0'),
    )
  })
  const roots = names.map((name, i) => {
    let row = Array.from({ length: 64 }, (_, j) => {
      const label = name + ' · ' + topics[j % 8] + ' ' + (1 + Math.floor(j / 8))
      const owners = [teams[name][j]]
      if (j >= 28) owners.push(teams[name][64 + j - 28])
      if ((j + 1) % 8 === 0) owners.push(teams[names[(i + 5) % names.length]][j])
      const date = new Date(Date.UTC(2020, j, 7)).toISOString().slice(0, 10)
      const quote = label + ': Yes'
      docs.push({
        id: 'd:ledger-' + i + '-' + j,
        title: label,
        department: name,
        origin: 'Synthetic',
        known: date,
        valid: date,
        format: 'Checklist',
        owners,
        text: quote,
        entries: [{ label, value: 'Yes', quote, locator: 'Record · line 1' }],
        note: 'Synthetic custody and required documentation, not observed employee behavior.',
      })
      return key(label)
    })
    let phase = 1
    while (row.length > 1) {
      const out: string[] = []
      for (let j = 0; j < row.length; j += 2) {
        const id = 'r:ledger-' + i + '-' + phase + '-' + j
        rules.push({
          id,
          label: name + ' · ' + (row.length === 2 ? 'Documented' : 'Stage ' + phase + '.' + (1 + j / 2)),
          op: 'all',
          inputs: row.slice(j, j + 2),
        })
        out.push(id)
      }
      row = out
      phase++
    }
    return row[0]
  })
  const programs = roots.map((root, i) => {
    const id = 'r:service-' + i
    const name = names[i] + ' launch'
    rules.push({
      id,
      label: name + ' ready',
      inputs: [root, roots[(i + 1) % roots.length]],
      op: 'all',
      note: 'All required records across two workstreams must be reachable.',
    })
    return { name, roots: [id] }
  })
  return {
    ...makeProject(uid(), 'Continuity · 5,000 people (synthetic)', 'Andes Archive launch ready'),
    domain: 'Synthetic directory',
    description:
      '50 teams · 3,200 required records · 50 connected programs. Simulated access, not tacit knowledge.',
    docs,
    rules,
    focus: programs[0].roots[0],
    organization: { teams, projects: programs },
    tips: ['What breaks if Member 0001 leaves?', 'What breaks if Andes Studio leaves?'],
  }
}
