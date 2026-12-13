import { exampleFiles, exampleQuestion } from './cases.ts'
import { relations } from '../engine/relations.ts'
import { HubRow } from './Connections.tsx'
import { RestoreArchive } from './Restore.tsx'
import { useMemo, useRef, useState, useEffect } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronRight,
  Download,
  FileText,
  FileUp,
  HardDrive,
  Plus,
  Trash2,
} from 'lucide-react'
import { linkSeries } from '../engine/experiments.ts'
import { parseCollection } from '../engine/collection.ts'
import { asSource, emptyMetadata, limits, parseText } from '../engine/ingest.ts'
import type { Metadata } from '../engine/ingest.ts'
import { compute, evaluate, operations, present } from '../engine/evidence.ts'
import { clip, dateText, entryKey, frame, normalize, uid } from '../engine/model.ts'
import type { Op, Project, Rule, Source } from '../engine/model.ts'
import { Dialog, ErrorNote, Item } from './common.tsx'
import { errorText, useWork } from './workspace.ts'
import { readFile, type InputMaterial } from './files.ts'
import { download, navigate } from './storage.ts'
import { retrieve } from '../engine/search.ts'

function PageImage({ image, page }: { image: Blob; page: number }) {
  const [src, set] = useState(''),
    [zoom, adjust] = useState(false)
  useEffect(() => {
    const link = URL.createObjectURL(image)
    set(link)
    return () => URL.revokeObjectURL(link)
  }, [image])
  return src ? (
    <div className="optical-sheet">
      <button
        type="button"
        aria-pressed={zoom}
        aria-label={'Magnify original page ' + page}
        onClick={() => adjust(!zoom)}
      >
        <img src={src} alt={'Original page ' + page} />
      </button>
    </div>
  ) : null
}
export function ImportSource() {
  const { raw: p, close, commit, inspect, toast, restore } = useWork()
  const [meta, set] = useState(emptyMetadata),
    [text, write] = useState(''),
    [format, change] = useState<'Text' | 'CSV'>('Text')
  const [entity, setEntity] = useState(''),
    [period, setPeriod] = useState(''),
    [unit, setUnit] = useState('')
  const [notice, notify] = useState(''),
    [reviewed, confirmScan] = useState(false)
  const [material, choose] = useState<InputMaterial>(),
    [busy, wait] = useState(false),
    [error, report] = useState('')
  const [batch, bundle] = useState<Source[]>([]),
    [sample, isSample] = useState<false | 'air' | 'chain'>(false)
  const input = useRef<HTMLInputElement>(null)
  const [comparison, compare] = useState<number>()
  function edit(patch: Partial<Metadata>) {
    set((m) => ({ ...m, ...patch }))
  }
  const parsed = useMemo(() => {
    if (!material && !text.trim()) return {}
    if (material && !material.scans?.length && !entity && !period && !unit) return { result: material }
    try {
      return {
        result: parseText(material?.text || text, material?.format || format, material?.name, {
          entity: entity.trim() || undefined,
          period: period.trim() || undefined,
          unit: unit.trim() || undefined,
        }),
      }
    } catch (err) {
      return { error: errorText(err) }
    }
  }, [text, material, format, entity, period, unit])
  async function load(file?: File) {
    if (!file || busy) return
    wait(true)
    report('')
    notify('')
    try {
      if (file.name.toLowerCase().endsWith('.atlas.json')) {
        if (file.size > limits.bytes) throw Error('Choose a collection up to 12 MiB.')
        bundle(parseCollection(await file.text()))
        isSample(false)
        return
      }
      confirmScan(false)
      compare(undefined)
      notify('')
      const d = await readFile(file, notify)
      choose(d)
      edit({ title: d.name.slice(0, 120) })
    } catch (err) {
      report(errorText(err))
    } finally {
      wait(false)
      if (input.current) input.current.value = ''
    }
  }
  async function loadSample(which: 'air' | 'chain') {
    wait(true)
    report('')
    try {
      if (which === 'chain') bundle(exampleFiles())
      else {
        const r = await fetch('./research/held-out.atlas.json')
        if (!r.ok) throw Error('Sample is unavailable.')
        bundle(parseCollection(await r.text()))
      }
      isSample(which)
    } catch (err) {
      report(errorText(err))
    } finally {
      wait(false)
    }
  }
  async function submit() {
    if (batch.length) {
      wait(true)
      report('')
      try {
        const docs = batch.map((d) => ({
          ...d,
          origin:
            sample === 'chain' ? ('Synthetic' as const) : sample === 'air' ? ('Public' as const) : d.origin,
          ingested: new Date().toISOString(),
          id: 'd:' + uid(),
        }))
        const all = [...p.docs, ...docs]
        if (all.reduce((n, d) => n + d.entries.length, 0) > limits.projectEntries)
          throw Error('Project limit: 24,000 entries. Create another project.')
        if (
          docs.some((d) =>
            p.docs.some(
              (s) => s.title === d.title && s.valid === d.valid && s.known === d.known && s.text === d.text,
            ),
          )
        )
          throw Error('At least one identical record is already present. No sources added.')
        const question = sample === 'chain' ? exampleQuestion : 'Net income growth from 2023 to 2024'
        await commit(
          linkSeries({
            ...p,
            docs: all,
            ...(sample === 'chain' && !p.docs.length ? { origin: 'Synthetic' as const, question } : {}),
            focus: p.focus || docs.at(-1)!.id,
            tips: sample && !p.tips.includes(question) ? [question, ...p.tips] : p.tips,
          }),
        )
        close()
        restore()
        inspect(docs.at(-1)!.id)
        toast(docs.length + ' sources added')
      } catch (err) {
        report(errorText(err))
      } finally {
        wait(false)
      }
      return
    }
    report('')
    wait(true)
    try {
      if (!parsed.result) throw Error(parsed.error || 'Choose a file or paste text.')
      if (material?.scans?.length && !reviewed)
        throw Error('Check the text against the scan before saving.')
      const source = { ...asSource(parsed.result, meta), ingested: new Date().toISOString() }
      if (material?.scans?.length)
        source.note =
          'Reviewed OCR text · pages ' + material.scans.map((s) => s.page).join(', ') + '. ' + source.note
      if (source.entries.length + p.docs.reduce((n, d) => n + d.entries.length, 0) > limits.projectEntries)
        throw Error('Project limit: 24,000 entries. Create another project or use a smaller file.')
      const existing = p.docs.find(
        (d) =>
          d.text === source.text &&
          d.valid === source.valid &&
          d.known === source.known &&
          d.title === source.title,
      )
      if (existing)
        throw Error('This source is already in your project. Give a second copy a distinct title.')
      const original = p.docs.find((d) => d.id === source.replaces)
      if (original && source.known < original.known)
        throw Error('A replacement cannot arrive before the original was known.')
      const updated = { ...p, docs: [...p.docs, source], focus: p.focus || source.id }
      await commit(linkSeries(updated))
      close()
      restore()
      inspect(source.id)
      const state = evaluate(updated).state.get(source.id)
      toast(
        state === 'Available'
          ? 'Source added · ' +
              source.entries.length +
              (source.entries.length === 1 ? ' entry' : ' entries')
          : 'Source added · ' + state,
      )
    } catch (err) {
      report(errorText(err))
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      title="Add a source"
      onClose={() => {
        if (!busy) close()
      }}
      wide
    >
      <form
        onSubmit={(ev) => {
          ev.preventDefault()
          submit()
        }}
      >
        <input
          ref={input}
          type="file"
          aria-label="Choose source file"
          hidden
          accept=".htm,.html,.txt,.pdf,.csv,.tsv,.md,.json"
          disabled={busy}
          onChange={(ev) => load(ev.target.files?.[0])}
        />
        {batch.length ? (
          <>
            <div className="line">
              <h3>{batch.length} sources ready</h3>
              <button type="button" className="text-link" onClick={() => bundle([])}>
                Change
              </button>
            </div>
            {sample === 'chain' && (
              <p>
                Synthetic case. Follow a trading name through two parent companies to a financial statement.
              </p>
            )}
            {sample === 'air' && (
              <p>
                Real Alaska Air Group 10-K extracts. After importing, open Investigate and try{' '}
                <b>Net income growth from 2023 to 2024</b>.
              </p>
            )}
            <div className="batch">
              {batch.map((d) => (
                <div className="item" key={d.id}>
                  <FileText />
                  <span className="item-label">
                    {d.title}
                    <small>
                      Known {d.known} · {d.entries.length} entries
                    </small>
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {!material ? (
              <>
                <button
                  type="button"
                  className="upload-zone"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                  onDragOver={(ev) => ev.preventDefault()}
                  onDrop={(ev) => {
                    ev.preventDefault()
                    load(ev.dataTransfer.files[0])
                  }}
                >
                  <FileUp />
                  <span>
                    <b aria-live="polite">
                      {busy ? notice || 'Reading locally…' : 'Choose a file or drop it here'}
                    </b>
                    <small>PDF incl. English scans, HTML, TXT, MD, CSV, TSV or .atlas.json · 12 MiB</small>
                  </span>
                  <ArrowUpRight />
                </button>
                <small>
                  Files stay in this browser profile. Use only non-sensitive documents on the public demo.
                </small>
                <div className="line sample">
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() => loadSample('air')}
                    type="button"
                  >
                    Try Alaska Air 10-K records
                  </button>
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() => loadSample('chain')}
                    type="button"
                  >
                    Trace ownership
                  </button>
                  <a href="./research/held-out.atlas.json" download className="text-link">
                    <Download />
                    Sample JSON
                  </a>
                </div>
                <div>
                  <div className="line">
                    <label htmlFor="note">Or paste a record</label>
                    <div className="mini-tabs">
                      {(['Text', 'CSV'] as const).map((f) => (
                        <button type="button" key={f} aria-pressed={format === f} onClick={() => change(f)}>
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    id="note"
                    data-focus
                    rows={4}
                    placeholder={
                      format === 'Text'
                        ? 'Output: 116 W\nBaseline: 100 W\nStatus: Approved'
                        : 'metric,value,unit\nOutput,116,W\nBaseline,100,W'
                    }
                    value={text}
                    onChange={(ev) => write(ev.target.value)}
                  />
                  <small>
                    {format === 'Text'
                      ? 'One “Label: value” per line creates fields. Other text becomes searchable passages.'
                      : 'Use metric,value,unit or row labels in column one with a header.'}
                  </small>
                </div>
              </>
            ) : (
              <div className="line">
                <span className="file-name">
                  <FileText />
                  {material.name}
                </span>
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    choose(undefined)
                    edit({ title: '' })
                  }}
                >
                  Change
                </button>
              </div>
            )}
            {!!material?.scans?.length && (
              <section className="scan-review">
                <h3>Check the scan</h3>
                <p>Compare names, columns and figures with the original before saving.</p>
                {material.scans.map((s) => (
                  <div className="scan-page" key={s.page}>
                    <div className="line">
                      <label htmlFor={'optical-' + s.page}>
                        Page {s.page} · OCR confidence {s.confidence}%
                      </label>
                      <button
                        type="button"
                        className="text-link"
                        aria-expanded={comparison === s.page}
                        aria-label={'Compare page ' + s.page}
                        onClick={() => compare(comparison === s.page ? undefined : s.page)}
                      >
                        {comparison === s.page ? 'Hide original' : 'Compare'}
                      </button>
                    </div>
                    {comparison === s.page && <PageImage image={s.image} page={s.page} />}
                    <textarea
                      id={'optical-' + s.page}
                      rows={6}
                      spellCheck={false}
                      value={material.text.split('\f')[s.page - 1]}
                      onChange={(ev) => {
                        const pages = material.text.split('\f')
                        pages[s.page - 1] = ev.target.value.replaceAll('\f', '')
                        confirmScan(false)
                        choose({ ...material, text: pages.join('\f') })
                      }}
                    />
                  </div>
                ))}
                <label className="scan-consent">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(ev) => confirmScan(ev.target.checked)}
                  />
                  I checked the scanned text
                </label>
              </section>
            )}
            <details className="reading">
              <summary>Set context for tables or reports</summary>
              <p className="context-note">
                Only supply missing details. Confirm the observations below before saving.
              </p>
              <label>
                Company or subject
                <input
                  value={entity}
                  maxLength={86}
                  placeholder="e.g. Northwind"
                  onChange={(ev) => setEntity(ev.target.value)}
                />
              </label>
              <div className="split">
                <label>
                  Fiscal period
                  <input
                    value={period}
                    maxLength={16}
                    placeholder="FY2025"
                    onChange={(ev) => setPeriod(ev.target.value)}
                  />
                </label>
                <label>
                  Units
                  <input
                    value={unit}
                    maxLength={26}
                    placeholder="USD millions"
                    onChange={(ev) => setUnit(ev.target.value)}
                  />
                </label>
              </div>
            </details>
            {parsed.result && (
              <details className="reading">
                <summary>
                  {parsed.result.entries.length} extracted{' '}
                  {parsed.result.entries.length === 1 ? 'entry' : 'entries'} · Review
                </summary>
                <div className="preview">
                  {parsed.result.entries.slice(0, 100).map((e, i) => (
                    <p key={i}>
                      {e.label} <b>{clip(present(e), 110)}</b>
                    </p>
                  ))}
                </div>
                {parsed.result.entries.length > 100 && <small>First 100 shown.</small>}
              </details>
            )}
            <div className="split">
              <label>
                Source title
                <input
                  placeholder={material?.name || 'Pasted note'}
                  maxLength={120}
                  value={meta.title}
                  onChange={(ev) => edit({ title: ev.target.value })}
                />
              </label>
              <label>
                Custodians <small>Optional</small>
                <input
                  maxLength={240}
                  placeholder="Mira, Leah"
                  value={meta.owners}
                  onChange={(ev) => edit({ owners: ev.target.value })}
                />
              </label>
            </div>
            <div className="split">
              <label>
                Valid from
                <input
                  type="date"
                  required
                  value={meta.valid}
                  onChange={(ev) => edit({ valid: ev.target.value })}
                />
                <small>When the record applies</small>
              </label>
              <label>
                Known from
                <input
                  type="date"
                  required
                  value={meta.known}
                  onChange={(ev) => edit({ known: ev.target.value })}
                />
                <small>When it became available</small>
              </label>
            </div>
            <details>
              <summary>Expiry or replacement</summary>
              <div className="split">
                <label>
                  Expires on
                  <input
                    type="date"
                    value={meta.until}
                    onChange={(ev) => edit({ until: ev.target.value })}
                  />
                </label>
                <label>
                  Replaces
                  <select value={meta.replaces} onChange={(ev) => edit({ replaces: ev.target.value })}>
                    <option value="">No replacement</option>
                    {p.docs.map((d) => (
                      <option value={d.id} key={d.id}>
                        {d.title} · {d.known}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <small>Replacement retires the entire earlier record while the new one applies.</small>
            </details>
          </>
        )}
        <ErrorNote value={error || (!batch.length && parsed.error) || ''} />
        <div className="line">
          <small>
            <HardDrive /> Local text only · Returns to live dates
          </small>
          <button
            className="btn primary"
            disabled={
              busy || (!batch.length && (!parsed.result || (!!material?.scans?.length && !reviewed)))
            }
          >
            <Plus />
            {batch.length ? 'Add collection' : 'Add source'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function Formula() {
  const { p, e, focus, close, commit, inspect, toast } = useWork()
  const fields = [...e.nodes.values()].filter((n) => n.value !== undefined && !n.id.startsWith('t:'))
  const [a, left] = useState(fields.some((n) => n.id === focus) ? focus : fields[0]?.id || '')
  const [b, right] = useState(fields.find((n) => n.id !== a)?.id || '')
  const [title, name] = useState(''),
    [op, setOp] = useState<Op>('difference'),
    [busy, wait] = useState(false),
    [error, report] = useState('')
  const rule: Rule = {
    id: 'r:' + uid(),
    label: title.trim(),
    op,
    inputs: [a, b],
    inputLabels: [a, b].map((id) => e.nodes.get(id)?.label || id),
  }
  const calc = a && b ? compute(rule, [e.nodes.get(a)!, e.nodes.get(b)!]) : undefined
  async function submit() {
    if (!calc || !rule.label || calc.value == null) return
    if ([...e.nodes.values()].some((n) => normalize(n.label) === normalize(title))) {
      report('This label is already used. Choose another name.')
      return
    }
    wait(true)
    report('')
    try {
      await commit({ ...p, rules: [...p.rules, rule], focus: p.origin === 'Imported' ? rule.id : p.focus })
      close()
      inspect(rule.id)
      toast('Formula added')
    } catch (err) {
      report(errorText(err))
    } finally {
      wait(false)
    }
  }
  const options = fields.map((f) => (
    <option key={f.id} value={f.id}>
      {f.label} · {clip(present(f, true), 44)}
    </option>
  ))
  return (
    <Dialog title="New formula" onClose={close}>
      {!b ? (
        <p>
          Import at least two fields with unambiguous values. Use <b>Label: value</b> on separate lines.
        </p>
      ) : (
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            submit()
          }}
        >
          <p>Link a new finding to its inputs. When either source changes, the result updates too.</p>
          <label>
            Finding name
            <input
              required
              data-focus
              maxLength={84}
              placeholder="Available budget"
              value={title}
              onChange={(ev) => name(ev.target.value)}
            />
          </label>
          <label>
            Input A
            <select value={a} onChange={(ev) => left(ev.target.value)}>
              {options}
            </select>
          </label>
          <label>
            Operation
            <select value={op} onChange={(ev) => setOp(ev.target.value as Op)}>
              {Object.entries(operations).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Input B
            <select value={b} onChange={(ev) => right(ev.target.value)}>
              {options}
            </select>
          </label>
          {calc?.value != null && (
            <div className="reading line">
              Result<b>{present(calc)}</b>
            </div>
          )}
          <ErrorNote
            value={
              error ||
              (a === b ? 'Choose two different fields.' : calc?.value == null ? calc?.reason || '' : '')
            }
          />
          <div className="form-bottom">
            <button
              className="btn primary"
              disabled={!rule.label || busy || !calc || calc.value == null || a === b}
            >
              Save formula <Check />
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

export function Find() {
  const { close, inspect, e, showSource } = useWork()
  const [q, set] = useState('')
  const hits = useMemo(
    () => (!q.trim() ? [...e.nodes.keys()].toReversed() : retrieve(e, q).map((h) => h.id)),
    [e, q],
  )
  const subjects = useMemo(
    () =>
      !q.trim()
        ? []
        : [...relations(e).hubs.values()].filter((h) => normalize(h.name).includes(normalize(q.trim()))),
    [e, q],
  )
  const docs = e.available.filter(
    (d) => !q.trim() || normalize(d.title + ' ' + d.owners.join(' ')).includes(normalize(q)),
  )
  return (
    <Dialog title="Find a point" onClose={close}>
      <input
        data-focus
        type="search"
        placeholder="Search findings, terms or sources"
        value={q}
        onChange={(ev) => set(ev.target.value)}
        aria-label="Search the map"
      />
      <div className="matches">
        {!!subjects.length && <h3>Connections · {subjects.length}</h3>}
        {subjects.slice(0, 4).map((h) => (
          <HubRow
            key={h.id}
            hub={h}
            onClick={() => {
              close()
              inspect(h.id)
            }}
          />
        ))}
        {!!docs.length && <h3>Sources · {docs.length}</h3>}
        {docs.slice(0, 5).map((doc) => (
          <Item e={e} id={doc.id} key={doc.id} open={showSource} />
        ))}
        <h3>Findings · {hits.length}</h3>
        {hits.slice(0, 50).map((id) => (
          <Item
            e={e}
            id={id}
            key={id}
            open={(v) => {
              close()
              inspect(v)
            }}
          />
        ))}
        {hits.length > 50 && <small>First 50 shown. Narrow your search for more.</small>}
        {!hits.length && !docs.length && <p>No matching records at these dates.</p>}
      </div>
    </Dialog>
  )
}

export function SnapshotForm() {
  const { p, raw, scope, close, commit, toast } = useWork()
  const [title, set] = useState(''),
    [error, report] = useState(''),
    [busy, wait] = useState(false)
  async function submit() {
    if (!title.trim()) return
    wait(true)
    try {
      const snapshot = { ...frame(p, scope), id: uid(), at: new Date().toISOString(), title: title.trim() }
      await commit({ ...raw, snapshots: [snapshot, ...raw.snapshots] })
      close()
      toast('Snapshot saved')
    } catch (err) {
      report(errorText(err))
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog title="Save snapshot" onClose={close}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault()
          submit()
        }}
      >
        <p>
          Freeze these dates, exclusions, {p.docs.length} source records and {p.rules.length} formulas.
          Later imports cannot change this view.
        </p>
        <label>
          Snapshot name
          <input
            required
            maxLength={80}
            data-focus
            value={title}
            onChange={(ev) => set(ev.target.value)}
            placeholder="Before the revised estimate"
          />
        </label>
        <ErrorNote value={error} />
        <div className="form-bottom">
          <button className="btn primary" disabled={busy || !title.trim()}>
            <CalendarPlus />
            Save snapshot
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function Settings({ projects }: { projects: Project[] }) {
  const { raw, close, commit } = useWork()
  const [confirm, ask] = useState(false),
    [error, report] = useState('')
  const reset = raw.origin !== 'Imported'
  const [title, name] = useState(raw.title),
    [q, question] = useState(raw.question)
  async function submit(remove = false) {
    try {
      await commit({ ...raw, title: title.trim(), question: q.trim() }, remove)
      close()
      if (remove) navigate()
    } catch (err) {
      report(errorText(err))
    }
  }
  return (
    <Dialog title="Project menu" onClose={close}>
      <div className="stack">
        <h3>Switch project</h3>
        <div>
          {projects.map((p) => (
            <a key={p.id} className="item" href={'#/' + p.id} onClick={close}>
              <span className="item-label">
                {p.title}
                <small>
                  {p.domain} · {p.docs.length} sources
                </small>
              </span>
              {p.id === raw.id ? <Check /> : <ChevronRight />}
            </a>
          ))}
        </div>
        <a href="#/" className="text-link" onClick={close}>
          All projects <ArrowRight />
        </a>
        {!reset && (
          <details>
            <summary>Edit name or question</summary>
            <form
              onSubmit={(ev) => {
                ev.preventDefault()
                submit()
              }}
            >
              <label>
                Project name
                <input required maxLength={72} value={title} onChange={(ev) => name(ev.target.value)} />
              </label>
              <label>
                Question
                <textarea maxLength={240} value={q} onChange={(ev) => question(ev.target.value)} />
              </label>
              <button className="btn" disabled={!title.trim()}>
                Save changes
              </button>
            </form>
          </details>
        )}
        <button
          className="btn"
          onClick={() =>
            download(raw.title + '-archive.json', JSON.stringify(raw, null, 2), 'application/json')
          }
        >
          <Download />
          Export project as JSON
        </button>
        <small>
          Includes all source text, formulas, snapshots and investigation history. Keep the file private.
        </small>
        <RestoreArchive />
        {(raw.version > 0 || !reset) &&
          (!confirm ? (
            <button className="text-link remove" onClick={() => ask(true)}>
              <Trash2 />
              {reset ? 'Reset sample' : 'Delete this project'}
            </button>
          ) : (
            <>
              <p>
                Remove all your local changes and history in <b>{raw.title}</b>? This cannot be undone.
              </p>
              <div className="form-bottom">
                <button className="btn" onClick={() => ask(false)}>
                  Cancel
                </button>
                <button className="btn danger" onClick={() => submit(true)}>
                  Confirm removal
                </button>
              </div>
            </>
          ))}
        <ErrorNote value={error} />
      </div>
    </Dialog>
  )
}

export function SourceReader({ id, index }: { id: string; index?: number }) {
  const { e, close, inspect } = useWork()
  const d = e.byId.get(id)
  const [filter, search] = useState('')
  if (!d) return null
  const state = e.state.get(id),
    active = state === 'Available'
  const focus = index == null ? undefined : d.entries[index]
  const entries = d.entries
    .map((entry, i) => ({ entry, i }))
    .filter(
      ({ entry }) =>
        !filter.trim() || normalize(entry.label + ' ' + entry.quote).includes(normalize(filter)),
    )
  return (
    <Dialog title={d.title} onClose={close} wide>
      <div className="stack reader">
        <div className="line">
          <span>
            {d.origin} · {d.format}
          </span>
          <b>{state}</b>
        </div>
        <dl>
          <dt>Valid from</dt>
          <dd>
            {dateText(d.valid)}
            {d.until && ' until ' + dateText(d.until) + ' (exclusive)'}
          </dd>
          <dt>Known from</dt>
          <dd>{dateText(d.known)}</dd>
          {d.ingested && (
            <>
              <dt>Arrived here</dt>
              <dd>{d.ingested.replace('T', ' ').slice(0, 19)} UTC</dd>
            </>
          )}
          <dt>Custody</dt>
          <dd>{d.owners.join(', ') || 'Shared archive'}</dd>
          {d.replaces && (
            <>
              <dt>Replaces</dt>
              <dd>{e.byId.get(d.replaces)?.title}</dd>
            </>
          )}
        </dl>
        {d.note && <p className="muted">{d.note}</p>}
        {active ? (
          <>
            {focus && (
              <blockquote className="highlighted">
                {typeof focus.value === 'number' && (
                  <strong className="cited-value">
                    {focus.label} — {present(focus)}
                    {focus.unit === 'USD' && Math.abs(focus.value) >= 1e6 && focus.value % 1000 === 0 && (
                      <span>
                        {' '}
                        ({(focus.value / 1e6).toLocaleString('en-US', { maximumFractionDigits: 3 })} USD
                        millions)
                      </span>
                    )}
                  </strong>
                )}
                <small>{focus.locator}</small>
                {focus.quote}
              </blockquote>
            )}
            <details open={d.text.length < 2000}>
              <summary>
                {d.format === 'CSV'
                  ? 'CSV text'
                  : d.origin === 'Public'
                    ? 'Normalized source'
                    : 'Source text'}
              </summary>
              <div className="raw-text">{d.text}</div>
            </details>
            {d.url && (
              <a className="text-link" href={d.url} rel="noreferrer" target="_blank">
                Open original record <ArrowUpRight />
              </a>
            )}
            <h3>Linked entries · {d.entries.length}</h3>
            {d.entries.length > 8 && (
              <input
                type="search"
                value={filter}
                onChange={(ev) => search(ev.target.value)}
                placeholder="Find a field or passage"
                aria-label="Find a source entry"
              />
            )}
            <div>
              {entries.slice(0, 80).map(({ entry, i }) => (
                <button
                  key={i}
                  className="item"
                  onClick={() => {
                    close()
                    inspect(entryKey(d, i))
                  }}
                >
                  <span className="item-label">
                    {entry.label}
                    <small>{entry.locator}</small>
                  </span>
                  <span className="item-value">{clip(present(entry, true), 40)}</span>
                  <ChevronRight className="chev" />
                </button>
              ))}
              {entries.length > 80 && <small>First 80 entries shown. Search to narrow.</small>}
              {!entries.length && <p>No matching entries.</p>}
            </div>
          </>
        ) : (
          <p>
            This source is outside the active evidence set. Change the date or restore access to read its
            contents.
          </p>
        )}
      </div>
    </Dialog>
  )
}
