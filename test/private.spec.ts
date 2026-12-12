import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
test('A private HTML report remains local and isolated; links and active content stay inert', async ({
  page: p,
  context,
  browser,
}) => {
  test.setTimeout(110000)
  const canary = 'Private' + randomUUID().replace(/-/g, '')
  const pathLeak: string[] = [],
    external: string[] = [],
    actions: string[] = []
  let requests = 0
  context.on('request', (r) => {
    if (!/^https?:/.test(r.url())) return
    requests++
    if (new URL(r.url()).origin !== 'http://127.0.0.1:14311') external.push(r.url())
    if ([r.url(), JSON.stringify(r.headers()), r.postData() || ''].some((s) => s.includes(canary)))
      pathLeak.push(r.resourceType())
    if (r.method() !== 'GET') actions.push(r.method())
  })
  p.on('dialog', async (d) => {
    actions.push('unexpected dialog')
    await d.dismiss()
  })
  context.on('page', () => actions.push('new page'))
  p.on('websocket', () => actions.push('websocket'))
  await p.goto('/')
  const csp = await p.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(csp).toContain("connect-src 'self'")
  await p.getByRole('button', { name: 'New project' }).click()
  await p.getByLabel('Project name').fill(canary)
  await p.getByRole('button', { name: 'Create & add source' }).click()
  const host = 'https://example.invalid/' + canary
  const markup =
    '<html><head><meta http-equiv="refresh" content="0;url=' +
    host +
    '"><style>@import "' +
    host +
    '";</style></head><body><script>window.alert("surprise")</script><img src="' +
    host +
    '"><iframe src="' +
    host +
    '"></iframe><a href="' +
    host +
    '">Evidence ' +
    canary +
    '</a><p>Signed minutes about the ' +
    canary +
    ' committee.</p><table><tr><th>Year</th><th>2025</th><th>2024</th></tr><tr><td>Net sales</td><td>$54</td><td>$36</td></tr></table></body></html>'
  await p
    .getByLabel('Choose source file')
    .setInputFiles({ name: canary + '.html', mimeType: 'text/html', buffer: Buffer.from(markup) })
  await expect(p.locator('.file-name')).toContainText(canary)
  await p.getByText('Set context for tables or reports').click()
  await p.getByLabel('Company or subject').fill('Faraday')
  await p.getByRole('dialog').getByRole('button', { name: 'Add source', exact: true }).click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.getByRole('button', { name: 'Read source' }).click()
  await expect(p.locator('.raw-text')).toContainText(canary)
  await expect(p.locator('.raw-text')).not.toContainText('surprise')
  await expect(p.locator('.raw-text img, .raw-text iframe, .raw-text a')).toHaveCount(0)
  await p.keyboard.press('Escape')
  await p.getByRole('link', { name: 'Investigate' }).click()
  await p.getByLabel('Investigation question').fill('What was Faraday sales growth from 2024 to 2025?')
  await p.getByRole('button', { name: 'Run investigation' }).click()
  await expect(p.locator('.answer')).toContainText('50%', { timeout: 60000 })
  await p.reload()
  await expect(p.locator('.answer')).toContainText('50%')
  expect(p.url()).not.toContain(canary)
  const clean = await browser.newContext()
  try {
    const other = await clean.newPage()
    await other.goto('http://127.0.0.1:14311/')
    await other.getByRole('button', { name: 'My projects' }).click()
    await expect(other.locator('body')).not.toContainText(canary)
  } finally {
    await clean.close()
  }
  expect(requests).toBeGreaterThan(0)
  expect(pathLeak).toEqual([])
  expect(external).toEqual([])
  expect(actions).toEqual([])
})
