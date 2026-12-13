import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'

test('Cover, layer counts, rotation, reset, zoom, selected evidence and phone layout', async ({
  page: p,
}) => {
  await p.goto('/')
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await b('Next source preview').click()
  const preview = p.locator('.plate-note .pin-title')
  const first = await preview.innerText()
  await b('Next source preview').click()
  expect(await preview.innerText()).not.toEqual(first)
  await b('Previous source preview').click()
  await expect(preview).toHaveText(first.replaceAll('\n', ''))
  await p.locator('.map-link').click()
  const toggle = b('Layers')
  if (!(await toggle.count())) await p.locator('.map-node').first().waitFor()
  await toggle.click()
  const canvas = p.locator('.space-stage.layers canvas')
  await expect(canvas).toBeVisible()
  await expect(p.locator('.shelf-label b')).toHaveText(['17', '57', '54'])
  await expect(p.locator('.shelf-counts')).not.toBeVisible()
  const pixels = await canvas.screenshot()
  await canvas.focus()
  await p.keyboard.press('ArrowRight')
  expect((await canvas.screenshot()).equals(pixels)).toBeFalsy()
  await p.keyboard.press('Home')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await b('Zoom in').click()
  await expect(p.locator('.shelf-label').first()).not.toBeVisible()
  await b('Fit map').click()
  await expect(p.locator('.shelf-label').first()).toBeVisible()
  const a = await new AxeBuilder({ page: p }).include('.spatial').analyze()
  expect(a.violations.map((x) => x.id)).toEqual([])
  for (const width of [768, 390, 320]) {
    await p.setViewportSize({ width, height: 776 })
    await expect(p.locator('.shelf-counts')).toBeVisible()
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  }
  await b('Focus map').click()
  await expect(p.locator('.map-node.core')).toBeVisible()
})

test('Real trace: verify a cell, inspect both workers, then replay a changed scenario', async ({
  page: p,
}) => {
  test.setTimeout(110000)
  await p.goto('/#/portfolio/investigate')
  const btn = p.getByRole('button', { name: 'Run investigation' })
  await btn.click()
  const activity = p.getByRole('region', { name: 'Investigation activity' })
  await expect(p.locator('.answer')).toContainText('2 of 3', { timeout: 50000 })
  await expect(activity.locator('.review-task')).toHaveCount(2)
  await activity.locator('.phase>summary').filter({ hasText: 'Verification' }).click()
  await activity.getByText('Open evidence', { exact: true }).click()
  await expect(activity.locator('.trace-ref')).toHaveCount(14)
  await activity.locator('.trace-ref').first().click()
  await expect(p.locator('dialog .highlighted')).toBeVisible()
  await p.keyboard.press('Escape')
  for (const actor of ['Skeptic', 'Historian']) {
    const row = activity.locator('.review-task').filter({ hasText: actor })
    await row.locator('summary').click()
    await expect(row.locator('p')).toBeVisible()
    await expect(row).toContainText(/(Separate worker|Local fallback) · replay checked/)
    await expect(row.locator('.replay-case')).toBeVisible()
  }
  const issues = await new AxeBuilder({ page: p }).include('.investigation').analyze()
  expect(issues.violations.map((v) => v.id)).toEqual([])
  const replay = activity.locator('.review-task').filter({ hasText: 'Historian' }).locator('.replay-case')
  await replay.click()
  await expect(p.locator('.inspector h3').filter({ hasText: 'Investigation history' })).toContainText('2', {
    timeout: 50000,
  })
  await p.setViewportSize({ width: 390, height: 844 })
  await p.locator('.phone-log>summary').click()
  await expect(activity.locator('.review-task')).toHaveCount(2)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

if (process.env.ATLAS_PRIZE)
  test('Complete public packet in the browser: a lead, an alternate issuer and a deliberate abstention', async ({
    page: p,
  }) => {
    test.setTimeout(210000)
    const b = (name: string) => p.getByRole('button', { name, exact: true })
    const external: string[] = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:14311/')) external.push(r.url())
    })
    await p.goto('/')
    await b('New project').click()
    await p.getByLabel('Project name').fill('Public announcements')
    await b('Create & add source').click()
    await p.getByLabel('Choose source file').setInputFiles({
      name: 'independent.atlas.json',
      mimeType: 'application/json',
      buffer: await readFile('work/prize/index.json'),
    })
    await b('Add collection').click()
    await expect(p.getByRole('dialog')).toHaveCount(0, { timeout: 21000 })
    await p.getByRole('link', { name: 'Investigate' }).click()
    const questions = (await readFile('work/prize/30.txt', 'utf8')).trim().split('\n')
    expect(questions).toHaveLength(30)
    for (const [i, name] of [
      [4, 'TD Bank Group'],
      [15, 'Teck Resources'],
      [20, ''],
    ] as const) {
      await p.getByLabel('Investigation question').fill(questions[i])
      await b('Run investigation').click()
      await expect(p.locator('.answer')).toContainText(
        name ? 'Candidate: ' + name : 'No single filing supports',
        { timeout: 60000 },
      )
      if (name) {
        await expect(p.locator('.claim-quote')).toHaveCount(3)
        await p
          .locator('.claim-quote')
          .first()
          .getByRole('button', { name: /Open reference/ })
          .first()
          .click()
        await expect(p.locator('dialog .highlighted')).toContainText(i === 4 ? 'Schwab' : 'Merger')
        await p.keyboard.press('Escape')
      }
    }
    expect(external).toEqual([])
  })

test('New source: separate the announcement date from a closing date and cite the correct row', async ({
  page: p,
}) => {
  test.setTimeout(80000)
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await btn('New project').click()
  await p.getByLabel('Project name').fill('Audit the timeline')
  await btn('Create & add source').click()
  const data = {
    sources: [
      {
        title: 'Merger update',
        entity: 'Willow',
        format: 'Text',
        known: '2025-09-30',
        valid: '2025-09-30',
        text: 'Acquisition of Lake Trees announced on June 11, 2025.\nAcquisition of Lake Trees completed on July 24, 2025.',
      },
    ],
  }
  await p.getByLabel('Choose source file').setInputFiles({
    name: 'fresh.atlas.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await btn('Add collection').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByRole('link', { name: 'Investigate' }).click()
  const q = p.getByLabel('Investigation question')
  await q.fill('When did Willow complete its acquisition of Lake Trees?')
  await btn('Run investigation').click()
  await expect(p.locator('.answer')).toContainText('July 24, 2025', { timeout: 45000 })
  const ref = p.locator('.claim-quote').getByRole('button', { name: /Open reference/ })
  await ref.click()
  await expect(p.locator('dialog .highlighted')).toContainText('Line 2')
  await expect(p.locator('dialog .highlighted')).toContainText('completed on July')
})

if (process.env.ATLAS_PRIZE)
  test('Seven sources: a calculation and register join, with all twelve original references accessible', async ({
    page: p,
  }) => {
    test.setTimeout(180000)
    const b = (name: string) => p.getByRole('button', { name, exact: true })
    const remote: string[] = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:14311/')) remote.push(r.url())
    })
    await p.goto('/')
    await b('New project').click()
    await p.getByLabel('Project name').fill('Peer register')
    await b('Create & add source').click()
    await p.getByLabel('Choose source file').setInputFiles({
      name: 'registered.atlas.json',
      mimeType: 'application/json',
      buffer: await readFile('work/prize/registered.json'),
    })
    await b('Add collection').click()
    await expect(p.getByRole('dialog')).toHaveCount(0, { timeout: 25000 })
    await p.getByRole('link', { name: 'Investigate' }).click()
    const questions = (await readFile('work/prize/30.txt', 'utf8')).trim().split('\n')
    await p.getByLabel('Investigation question').fill(questions[4])
    await b('Run investigation').click()
    await expect(p.locator('.answer')).toContainText('TD Bank Group · second quarter 2025', {
      timeout: 60000,
    })
    const claims = p.locator('.claim-inference')
    await expect(claims).toHaveCount(5)
    for (const [i, t] of ['Charles Schwab', '8,568', '+238', '3,626', 'Toronto-Dominion'].entries())
      await expect(claims.nth(i)).toContainText(t)
    const rows = [
      'Sale of Schwab',
      'February 12',
      '8,568',
      'Canadian dollars',
      '238',
      'last year',
      '3,789',
      '2025 Results',
      'Toronto-Dominion',
      'Bank of Montreal',
      'Toronto-Dominion',
      'six largest banks',
    ]
    for (const [i, str] of rows.entries()) {
      await claims
        .getByRole('button', { name: new RegExp('Open reference ' + (i + 1) + ' ·') })
        .first()
        .click()
      await expect(p.locator('dialog .highlighted')).toContainText(str)
      await p.keyboard.press('Escape')
    }
    await p.setViewportSize({ width: 390, height: 844 })
    await expect(claims.last()).toContainText('Toronto-Dominion')
    await expect(p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true)
    expect(remote).toEqual([])
  })

if (process.env.ATLAS_SECTOR)
  test('Sector replays in a browser: public full reports, no derived fields supplied', async ({
    page: p,
  }) => {
    test.setTimeout(240000)
    const remote: string[] = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:14311/')) remote.push(r.url())
    })
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    const b = (name: string) => p.getByRole('button', { name, exact: true })
    for (const [path, items] of [
      [
        'work/judge/packet.json',
        [
          [
            'Which grew faster from FY2024 to FY2025 at WSP Global Inc., revenue or net income?',
            '28.3419 pp',
          ],
          [
            'When did WSP Global Inc. complete its acquisition of POWER Engineers, Incorporated?',
            'October 1, 2024',
          ],
          ['What was WSP Global Inc. revenue for FY2028?', 'Missing:'],
        ],
      ],
      [
        'work/judge2/combined-packet.json',
        [
          [
            'Which grew faster from FY2024 to FY2025 at Bunge Global SA, revenue or net income?',
            '61.4668 pp',
          ],
          ['When did Bunge Global SA complete its acquisition of Viterra Limited?', 'July 2, 2025'],
          [
            'Which company had the highest revenue growth from FY2024 to FY2025?',
            'Bunge Global SA (32.4264%)',
          ],
          ['What was Service Corporation International revenue for FY2028?', 'Missing:'],
        ],
      ],
    ] as const) {
      await p.goto('/')
      await b('New project').click()
      await p.getByLabel('Project name').fill('Public study ' + items.length)
      await b('Create & add source').click()
      await p
        .getByLabel('Choose source file')
        .setInputFiles({
          name: 'earnings.atlas.json',
          mimeType: 'application/json',
          buffer: await readFile(path),
        })
      await b('Add collection').click()
      await expect(p.getByRole('dialog')).toHaveCount(0, { timeout: 30000 })
      await p.getByRole('link', { name: 'Investigate' }).click()
      for (const [q, a] of items) {
        await p.getByLabel('Investigation question').fill(q)
        await b('Run investigation').click()
        await expect(p.locator('.answer')).toContainText(a, { timeout: 45000 })
        if (q.startsWith('When did')) {
          await p
            .locator('.claim-quote')
            .first()
            .getByRole('button', { name: /Open reference/ })
            .first()
            .click()
          await expect(p.locator('dialog .highlighted')).toContainText(a)
          await p.keyboard.press('Escape')
        }
      }
    }
    expect(remote).toEqual([])
    expect(errors).toEqual([])
  })
