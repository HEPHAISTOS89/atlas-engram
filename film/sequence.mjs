// All action and results originate from the app. Only local public reports.
// Recorded at 30 frames of video per second; edits compress loading time.
import { film } from './camera.mjs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const packet = await readFile('work/transfer/full.atlas.json')
await film('atlas', async (cam) => {
  const { open, click, drag, key, move, hide, to, tick, sleep, index } = cam
  const b = (name) => cam.page.getByRole('button', { name, exact: true })
  const l = (name) => cam.page.getByRole('link', { name, exact: true })
  const txt = (name) => cam.page.getByText(name, { exact: true })
  const el = (s) => cam.page.locator(s).first()
  const ready = async (s) => {
    for (let i = 0; i < 150; i++) {
      if (await el(s).isVisible()) return
      await tick(52)
      await sleep(35)
    }
    throw Error('Not ready: ' + s)
  }
  const ease = (t) => t * t * (3 - 2 * t)
  const scroll = async (t, d, s, amount) => {
    await to(t)
    const from = await el(s).evaluate((o) => o.scrollTop)
    for (let j = 1; j <= d; j++) {
      await el(s).evaluate((o, y) => (o.scrollTop = y), from + ease(j / d) * amount)
      await to((index() + 1) / 75)
    }
  }
  const seek = async (s, x = 0.5) =>
    el(s).evaluate((node, x) => {
      let up = node.parentNode
      while (
        up &&
        up !== document.body &&
        !(
          up.scrollHeight > up.clientHeight + 20 &&
          ['scroll', 'auto'].includes(getComputedStyle(up).overflowY)
        )
      )
        up = up.parentNode
      if (!up || up === document.body) node.scrollIntoView({ block: 'center' })
      else
        up.scrollTop +=
          node.getBoundingClientRect().top - up.getBoundingClientRect().top - up.clientHeight * x
    }, x)
  let p = await open('')
  await ready('.armillary canvas')
  await drag(0.98, [462, 477], [322, 534], 0.58)
  await hide()
  await to(2)

  // Import a real local collection. Reading and validating the source files
  // are set up off camera, not reproduced using a staged DOM.
  p = await open('')
  await b('New project').click({ force: true })
  await tick(260)
  await p.getByLabel('Project name').fill('Ten financial reports')
  await b('Create & add source').click({ force: true })
  await tick(315)
  await p
    .getByLabel('Choose source file')
    .setInputFiles({ name: 'annual.atlas.json', mimeType: 'application/json', buffer: packet })
  await p.getByText('10 sources ready').waitFor()
  await b('Add collection').click({ force: true })
  await ready('.space-stage[data-ready]')
  await tick(2100)
  await b('Whole graph').click({ force: true })
  await ready('.space-stage.universe[data-ready]')
  await tick(2100)
  assert.match(await el('.orbit-filter').innerText(), /21,752/)
  await drag(2.43, [638, 419], [509, 418], 0.83)
  await click(4.17, '.orbit-filter', 0.4)
  await ready('.space-stage.universe[data-ready]')
  assert.match(await el('.orbit-filter').innerText(), /319/)
  await drag(4.76, [409, 437], [509, 409], 0.69)
  await hide()
  await to(6)

  p = await open('#/portfolio/investigate', 450, true)
  await ready('.investigation textarea')
  const q = 'Which companies grew R&D faster than revenue from 2020 to 2025, and why?'
  await p.getByLabel('Investigation question').fill(q)
  await click(7, b('Run investigation'))
  await to(8.35)
  await el('.answer').waitFor({ timeout: 35000 })
  assert.match(await el('.answer').innerText(), /2 of 3/)
  await scroll(8.6, 56, '.inspector', 687)
  await scroll(9.4, 42, '.investigation .scroll-area', 318)
  await to(10.75)
  await click(11.13, p.getByRole('button', { name: /Open reference/ }).first())
  await ready('dialog .highlighted')
  await hide()
  await key(12.55, 'Escape')
  await click(13.24, b('Trace calculation').first())
  await ready('.space-stage[data-ready] .map-node')
  await move(14.1, [755, 634])
  await hide()
  await to(15)

  p = await open('#/network/sources', 440, true)
  await b('Conflicts').click()
  await p.getByLabel('Claim to check').fill('The Harbor release was approved for deployment.')
  await seek('.conflict-lab .composer', 0.36)
  await click(15.61, b('Check claim'))
  await to(16.17)
  await el('.conflict-lab [data-verdict]').waitFor({ timeout: 35000 })
  assert.ok((await p.locator('.conflict-lab [data-verdict="Possible conflict"]').count()) > 0)
  await seek('.hypothesis-heading', 0.14)
  await move(16.76, '.conflict-lab [data-verdict="Possible conflict"]')
  await hide()
  await to(18)
  // A separate, labeled comparison of Apple's fiscal 2026 and fiscal 2025 disclosures.
  p = await open('#/finance', 1200)
  await ready('.space-stage[data-ready] .map-node')
  await click(19.87, p.getByRole('button', { name: /Break the conclusion/i }))
  await ready('.impact')
  await click(21.12, p.getByRole('checkbox', { name: /FY2026/ }))
  await to(22.15)
  assert.equal(await el('.impact strong').innerText(), 'Unknown')
  await hide()
  await click(23.54, b('Restore all'))
  await to(24.32)
  assert.equal(await el('.impact strong').innerText(), 'Yes')
  await click(25.26, l('Time machine'))
  await click(26, txt('Compare two dates'))
  await p.getByLabel('Comparison cutoff').fill('2026-11-02')
  await tick(180)
  assert.deepEqual(await p.locator('.time-pair b').allTextContents(), ['Unknown', 'Yes'])
  await scroll(26.29, 32, '.inspector', 235)
  await click(27.25, b('Swap cutoffs'))
  await hide()
  await to(28.46)
  assert.deepEqual(await p.locator('.time-pair b').allTextContents(), ['Yes', 'Unknown'])
  await click(28.94, b('Previous disclosure'))
  await hide()
  await to(30)

  p = await open('#/network/stress')
  await b('Staff loss').click({ force: true })
  await tick(520)
  await click(30.8, b('Data systems'))
  await to(32)
  assert.equal(await el('.impact strong').innerText(), 'Unknown')
  await click(32.37, b('Restore all'))
  await hide()
  await to(34)

  p = await open('#/evaluation')
  await ready('.rank-plot')
  await move(35.06, txt('Recall@10'))
  await hide()
  await to(35.79)
  await click(36.1, b('Scale'))
  await hide()
  await to(38)
  p = await open('/')
  await ready('.armillary canvas')
  await to(39)
})
