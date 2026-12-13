import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
test('Tracefold: inspect a real run, walk the paper stack and return after removing a reference', async ({
  page: p,
  browserName,
}) => {
  test.setTimeout(110000)
  const errors: string[] = [],
    remote: string[] = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== '127.0.0.1') remote.push(r.url())
  })
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  await p.goto('/')
  await expect(p).toHaveTitle('Tracefold')
  await p.getByRole('link', { name: 'Try demo: Tideglass' }).click()
  await expect(p.locator('.local-inquiry')).toContainText('Synthetic case')
  await b('Run investigation').click()
  await expect(p.locator('.answer h3[aria-live]')).toContainText('USD 418,000,000', { timeout: 50000 })
  await expect(p.locator('.live-work')).toHaveCount(0)
  await b('Replay steps').click()
  await expect(b('Play')).toBeVisible()
  const slider = p.getByRole('slider', { name: 'Recorded step' })
  await slider.press('End')
  await expect(p.locator('.replay-caption')).toContainText(/Historian|Skeptic|Verifier|Independent/)
  await slider.press('Home')
  await expect(p.locator('.replay-caption')).toContainText('Archive filter')
  await b('Close replay').click()
  await b('Explore evidence').click()
  const dialog = p.getByRole('dialog', { name: 'Evidence stack' })
  await expect(dialog).toBeVisible()
  await expect(b('Previous evidence')).toBeDisabled()
  for (const [i, needle] of [
    'trading name',
    'wholly owned',
    '100%',
    'no parent',
    '418,000,000',
  ].entries()) {
    if (i) await p.keyboard.press('ArrowRight')
    await expect(dialog.locator('.proof-quote')).toContainText(needle)
    await expect(dialog.locator('.proof-sheet[aria-pressed=true] b')).toHaveText('0' + (i + 1))
  }
  await expect(b('Next evidence')).toBeDisabled()
  await p.setViewportSize({ width: 320, height: 716 })
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true)
  await b('Previous evidence').click()
  await expect(dialog.locator('.proof-quote')).toContainText('no parent')
  if (browserName === 'chromium') {
    const check = await new AxeBuilder({ page: p }).include('dialog').analyze()
    expect(check.violations.map((v) => [v.id, v.nodes[0].target])).toEqual([])
  }
  await b('Open source').click()
  await expect(p.locator('dialog .highlighted')).toContainText('no parent')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.locator('.review-task').filter({ hasText: 'Skeptic' }).locator('summary').click()
  await p.locator('.replay-case').first().click()
  await expect(p.locator('.run-switch')).toContainText('5 → 0', { timeout: 45000 })
  await expect(p.locator('.answer')).not.toContainText('418,000,000')
  await expect(b('Explore evidence')).toHaveCount(0)
  await b('Original').click()
  await expect(b('Explore evidence')).toBeVisible()
  await p.reload()
  await expect(p.locator('.ownership-path li')).toHaveCount(5)
  expect(errors).toEqual([])
  expect(remote).toEqual([])
})
test('Working indicator follows the pending run and is cleared on cancel', async ({ page: p }) => {
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto('/#/tideglass/investigate')
  const run = p.getByRole('button', { name: 'Run investigation' })
  let unblock!: () => void
  const held = new Promise<void>((r) => {
    unblock = r
  })
  await p.route('**/*investigation.worker*', async (route) => {
    await held
    await route.continue().catch(() => {})
  })
  try {
    await run.click()
    await expect(p.locator('.live-work .fold-pulse')).toBeVisible()
    await expect(p.locator('.activity')).toHaveAttribute('aria-busy', 'true')
    await p.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(run).toBeEnabled()
    await expect(p.locator('.live-work')).toHaveCount(0)
    await expect(p.locator('.answer')).toHaveCount(0)
  } finally {
    unblock()
  }
})
