import { expect, test } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
test('A synthetic trade name leads to five inspectable records; one missing link stops the claim', async ({
  page: p,
  browserName,
}) => {
  test.setTimeout(100000)
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await b('New project').click()
  await p.getByLabel('Project name').fill('Shipping group')
  await b('Create & add source').click()
  await b('Trace ownership').click()
  await expect(p.getByRole('dialog')).toContainText('Synthetic case')
  await b('Add collection').click()
  await p.getByRole('link', { name: 'Investigate' }).click()
  const query = p.getByLabel('Investigation question')
  await expect(query).toHaveValue(/Tideglass/)
  await b('Run investigation').click()
  const answer = p.locator('.answer'),
    path = answer.locator('.ownership-path')
  await expect(answer).toContainText('Skerry Holdings · Revenue · FY2025: USD 418,000,000', {
    timeout: 30000,
  })
  await expect(path.locator('li')).toHaveCount(5)
  if (browserName === 'chromium') {
    await p.screenshot({ path: 'work/finish/chain.png' })
    const axe = await new AxeBuilder({ page: p }).include('.investigation').analyze()
    expect(axe.violations.map((v) => v.id)).toEqual([])
  }
  for (const [i, part] of ['trading name', 'wholly owned', '100%', 'no parent', '418'].entries()) {
    const ref = path.getByRole('button').nth(i)
    await ref.focus()
    await p.keyboard.press('Enter')
    await expect(p.locator('.highlighted').first()).toContainText(part)
    await p.keyboard.press('Escape')
  }
  const panel = p.getByRole('region', { name: 'Investigation activity' })
  await panel.locator('.phase>summary').filter({ hasText: 'Verification' }).click()
  await expect(panel).toContainText('Verified the path and answer')
  const row = panel.locator('.review-task').filter({ hasText: 'Skeptic' })
  await row.locator('summary').click()
  await row.locator('.replay-case').click()
  const pair = p.getByRole('group', { name: 'Compare investigations' })
  await expect(pair).toBeVisible({ timeout: 35000 })
  await expect(path).toHaveCount(0)
  await expect(answer.locator('h3').first()).not.toContainText('418,000,000')
  await b('Original').click()
  await expect(path.locator('li')).toHaveCount(5)
  await p.setViewportSize({ width: 375, height: 812 })
  await path.scrollIntoViewIfNeeded()
  await expect(path).toBeInViewport()
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  if (browserName === 'chromium') await p.screenshot({ path: 'work/finish/chain-phone.png' })
  await path.getByRole('button').last().click()
  await expect(p.locator('.highlighted').first()).toContainText('418')
  expect(errors).toEqual([])
})
test('Only a dated, paged shelf selection crosses the browser boundary', async ({ page: p }) => {
  test.setTimeout(90000)
  mkdirSync('work', { recursive: true })
  const tmp = mkdtempSync('work/export-')
  try {
    const data = join(tmp, 'raw.ndjson'),
      out = join(tmp, 'selected.atlas.json')
    const cli = (op: string, ...args: string[]) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          ['engram/shelf-cli.ts', op, join(tmp, 'm.db'), join(tmp, 'm.atlas-key'), ...args],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        ),
      )
    const rows = JSON.parse(readFileSync('research/chain.atlas.json', 'utf8')).sources as {
      title: string
    }[]
    writeFileSync(
      data,
      rows
        .map((s, i) => JSON.stringify({ id: String(i), source: { ...s, title: s.title + ' · Wharf' } }))
        .join('\n'),
    )
    cli('init')
    expect(cli('append', data).added).toBe(7)
    expect(cli('export', 'Wharf', '2026-04-01', out)).toMatchObject({ pages: 2, documents: 6 })
    expect(readFileSync(out, 'utf8')).not.toContain('Bancroft')
    const b = (name: string) => p.getByRole('button', { name, exact: true })
    await p.goto('/')
    await b('New project').click()
    await p.getByLabel('Project name').fill('Archive selection')
    await b('Create & add source').click()
    await p.getByLabel('Choose source file').setInputFiles(out)
    await expect(p.getByRole('dialog')).toContainText('6 sources ready')
    await b('Add collection').click()
    await p.getByRole('link', { name: 'Investigate' }).click()
    const q = 'What was the FY2025 operating income of the ultimate parent of Tideglass?'
    const cliAnswer = cli('ask', 'Wharf', '2026-04-01', q).result.answer
    expect(cliAnswer).toBe('Skerry Holdings · Operating income · FY2025: USD 54,000,000')
    await p.getByLabel('Investigation question').fill(q)
    await b('Run investigation').click()
    await expect(p.locator('.answer')).toContainText(cliAnswer, { timeout: 30000 })
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
