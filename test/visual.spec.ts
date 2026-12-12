import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

async function settled(p: Page) {
  await p.evaluate(() => document.fonts.ready)
  await p.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  )
  await p.mouse.move(3, 3)
}
for (const width of [1440, 390]) {
  test('Visual regression · ' + width + ' · home, graph and withdrawal', async ({ page: p }) => {
    await p.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    await p.goto('/')
    await expect(p.locator('.armillary .space-stage[data-ready] canvas')).toBeVisible()
    await settled(p)
    await expect(p).toHaveScreenshot('library-' + width + '.png')
    await p.goto('/#/finance')
    await expect(p.locator('.space-stage[data-ready] .map-node')).toHaveCount(9)
    await settled(p)
    await expect(p).toHaveScreenshot('trace-' + width + '.png')
    await p.getByRole('link', { name: 'Stress tests' }).click()
    await p.getByRole('checkbox', { name: /FY2026/ }).check()
    await expect(p.locator('.map-node.core')).toContainText('Unknown')
    const withheld = p.locator('.map-node.lost.Source')
    await expect(withheld).toHaveAccessibleDescription(/Unavailable/)
    if (width === 1440) await expect(withheld).toContainText('Unavailable')
    await p.evaluate(() => window.scrollTo(0, 0))
    await settled(p)
    await expect(p).toHaveScreenshot('withdrawal-' + width + '.png')
  })
}
test('All seed graph labels clear the canvas and other points at five breakpoints', async ({ page: p }) => {
  for (const world of ['finance', 'lab', 'software', 'university']) {
    await p.goto('/#/' + world)
    await expect(p.locator('.map-node.core')).toBeVisible()
    for (const [width, height] of [
      [320, 620],
      [390, 844],
      [768, 1024],
      [1280, 720],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height })
      await settled(p)
      await expect(p.locator('.declutter')).toHaveCount(0)
      const overlaps = await p.evaluate(() => {
        const dims = [...document.querySelectorAll('.node-caption,.vertex')].map((el) => ({
          label:
            el.closest('button')!.getAttribute('aria-description') || el.closest('button')!.textContent,
          box: el.getBoundingClientRect(),
        }))
        const c = document.querySelector('.graph-canvas')!.getBoundingClientRect()
        return dims.flatMap(({ label, box: b }, i) => {
          if (b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1)
            return [label + ' clipped']
          return dims
            .slice(i + 1)
            .filter(
              ({ label: l, box: a }) =>
                l !== label &&
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
            )
            .map((q) => q.label + ' hits ' + label)
        })
      })
      expect(overlaps, world + ' at ' + width + 'px').toEqual([])
    }
  }
})
