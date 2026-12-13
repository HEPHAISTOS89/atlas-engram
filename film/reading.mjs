// Edition cut. No injected results or simulated agent progress. Bare frames
// are captured from production with a local-only network assertion.
import { film } from './camera.mjs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const packet = await readFile('work/canada/raw.atlas.json')
assert.equal(JSON.parse(packet.toString()).sources.length, 3)
await film(
  'atlas',
  async (cam) => {
    const { open, click, drag, to, key, hide, tick, sleep } = cam
    const b = (name) => cam.page.getByRole('button', { name, exact: true })
    const el = (css) => cam.page.locator(css).first()
    const ready = async (css) => {
      for (let i = 0; i < 300; i++) {
        if (await el(css).isVisible()) return
        await sleep(40)
        await tick(50)
      }
      throw Error('Not ready: ' + css)
    }
    let page = await open('')
    await ready('.armillary .space-stage[data-ready]')
    await drag(0.51, [490, 505], [371, 491], 0.91)
    await hide()
    await click(2.05, '.inquire', 0.48)
    await ready('.composer')
    await click(2.97, b('Run investigation'), 0.39)
    await hide()
    await ready('.answer .growth')
    assert.match(await el('.answer').innerText(), /2 of 3/)
    await to(4.03)
    await click(4.41, el('.review-task summary'))
    await ready('.review-task[open] p')
    await click(5.38, el('.review-task[open] .replay-case'))
    await hide()
    await ready('.run-switch')
    assert.match(await el('.answer').innerText(), /1 of 2/)
    assert.match(await el('.run-switch').innerText(), /14 → 11 citations/)
    await to(6.26)
    await click(6.64, b('Original'), 0.32)
    await ready('.growth-group')
    assert.match(await el('.answer').innerText(), /2 of 3/)
    assert.equal(await page.locator('.growth-group').count(), 3)
    await click(7.46, el('.change-row .growth-links button'))
    await ready('dialog .highlighted')
    await hide()
    await to(8.85)
    await key(8.87, 'Escape')
    await click(9.37, b('Trace calculation').first())
    await ready('.space-stage.trace[data-ready]')
    await click(10.25, b('Layers'))
    await ready('.space-stage.layers[data-ready]')
    assert.equal(await page.locator('.shelf-label').count(), 3)
    await drag(11.11, [534, 329], [395, 375], 0.9)
    await hide()
    await to(12.46)
    page = await open('#/finance')
    await ready('.space-stage.trace[data-ready] .map-node')
    await click(13.55, page.getByRole('button', { name: /Break the conclusion/i }))
    await ready('.impact')
    await click(14.65, page.getByRole('checkbox', { name: /FY2026/ }))
    await hide()
    await to(15.92)
    assert.equal(await el('.impact strong').innerText(), 'Unknown')
    await click(16.38, b('Restore all'))
    await hide()
    await to(17.5)
    assert.equal(await el('.impact strong').innerText(), 'Yes')
    page = await open('')
    await b('New project').click({ force: true })
    await tick(320)
    await page.getByLabel('Project name').fill('Canadian filings')
    await b('Create & add source').click({ force: true })
    await tick(315)
    await page
      .getByLabel('Choose source file')
      .setInputFiles({ name: 'public.atlas.json', mimeType: 'application/json', buffer: packet })
    await page.getByText('3 sources ready').waitFor()
    await b('Add collection').click({ force: true })
    await ready('.space-stage[data-ready]')
    await tick(420)
    await page.getByRole('link', { name: 'Investigate' }).click({ force: true })
    await ready('.composer')
    await page
      .getByLabel('Investigation question')
      .fill(
        'Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?',
      )
    await page.getByLabel('Investigation question').blur()
    await tick(350)
    await click(18.45, b('Run investigation'), 0.42)
    await hide()
    await ready('.answer .growth')
    assert.match(await el('.answer').innerText(), /1 of 3 comparable series: TD Bank Group/)
    await to(19.74)
    await click(20.06, b('Gap'))
    await hide()
    await to(20.27)
    for (let j = 1; j <= 28; j++) {
      const x = j / 28
      await el('.investigation .scroll-area').evaluate(
        (o, t) => (o.scrollTop = t),
        x * x * (3 - 2 * x) * 289,
      )
      await to((cam.index() + 1) / 75)
    }
    await to(21.5)
    assert.match(
      await page.locator('.growth-group').filter({ hasText: 'TD Bank Group' }).innerText(),
      /113\.83/,
    )
    await click(21.92, b('Inputs for TD Bank Group'))
    await hide()
    await to(23)
  },
  24,
)
