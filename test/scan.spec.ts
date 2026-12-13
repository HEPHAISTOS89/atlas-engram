import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// Two different pages with no selectable text, OCR or metadata layer.
async function imagePDF(page: Page) {
  const pages = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 580
    const g = canvas.getContext('2d')!
    return ['Units shipped: 7450', 'Units returned: 125'].map((line) => {
      g.fillStyle = 'white'
      g.fillRect(0, 0, 1200, 580)
      g.fillStyle = 'black'
      g.font = '52px Arial'
      g.fillText('Warehouse record', 90, 130)
      g.fillText(line, 90, 260)
      g.fillText('End of report', 90, 410)
      return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
    })
  })
  const content = 'q 600 0 0 290 0 0 cm /ImageA Do Q'
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>']
  for (const base64 of pages) {
    const image = Buffer.from(base64, 'base64').toString('latin1')
    const i = objects.length + 1
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 290] /Resources << /XObject << /ImageA ' +
        (i + 2) +
        ' 0 R >> >> /Contents ' +
        (i + 1) +
        ' 0 R >>',
      '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
      '<< /Type /XObject /Subtype /Image /Width 1200 /Height 580 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        image.length +
        ' >>\nstream\n' +
        image +
        '\nendstream',
    )
  }
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((s, i) => {
    const start = pdf.length
    pdf += i + 1 + ' 0 obj\n' + s + '\nendobj\n'
    return String(start).padStart(10, '0') + ' 00000 n \n'
  })
  const address = pdf.length
  pdf +=
    'xref\n0 ' +
    (objects.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets.join('') +
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' +
    address +
    '\n%%EOF\n'
  return Buffer.from(pdf, 'latin1')
}
test('Optical reading stays local, requires review and keeps the second page address', async ({
  page: p,
  browserName,
}) => {
  test.setTimeout(110000)
  const b = (name: string) => p.getByRole('button', { name, exact: true })
  const outside: string[] = [],
    errors: string[] = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== '127.0.0.1')
      outside.push(new URL(r.url()).hostname)
  })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('/')
  await b('New project').click()
  await p.getByLabel('Project name').fill('Optical records')
  await b('Create & add source').click()
  const data = await imagePDF(p)
  expect(data.includes('Units returned')).toBe(false)
  await p
    .getByLabel('Choose source file')
    .setInputFiles({ name: 'warehouse.pdf', mimeType: 'application/pdf', buffer: data })
  await expect(p.getByText('Check the scan').or(p.getByRole('alert'))).toBeVisible({ timeout: 97000 })
  expect(await p.getByRole('alert').allTextContents()).toEqual([])
  const first = p.getByLabel(/Page 1 · OCR confidence/),
    second = p.getByLabel(/Page 2 · OCR confidence/)
  expect(await first.inputValue()).toMatch(/Units shipped:\s+7450/)
  expect(await second.inputValue()).toMatch(/Units returned:\s+125/)
  const add = p.getByRole('dialog').getByRole('button', { name: 'Add source', exact: true })
  await expect(add).toBeDisabled()
  const check = p.getByLabel('I checked the scanned text')
  await b('Compare page 1').click()
  const source = p.getByRole('img', { name: 'Original page 1' })
  await expect(source).toBeVisible()
  await b('Magnify original page 1').click()
  await expect(b('Magnify original page 1')).toHaveAttribute('aria-pressed', 'true')
  await b('Compare page 2').click()
  await expect(source).toHaveCount(0)
  const other = p.getByRole('img', { name: 'Original page 2' })
  await expect(other).toBeVisible()
  expect(
    await other.evaluate(
      (el) => el instanceof HTMLImageElement && el.naturalWidth > 500 && el.src.startsWith('blob:'),
    ),
  ).toBe(true)
  await check.check()
  await expect(add).toBeEnabled()
  await second.fill((await second.inputValue()).trim() + '\nReviewed.')
  await expect(add).toBeDisabled()
  await other.scrollIntoViewIfNeeded()
  if (browserName === 'chromium') await p.screenshot({ path: 'work/finish/scan.png' })
  await p.setViewportSize({ width: 375, height: 812 })
  await expect(other).toBeVisible()
  expect(await p.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await p.setViewportSize({ width: 1440, height: 900 })
  await check.check()
  await add.click()
  await p.getByRole('link', { name: 'Investigate' }).click()
  await p.getByLabel('Investigation question').fill('Units returned')
  await b('Run investigation').click()
  await expect(p.locator('.answer')).toContainText('125', { timeout: 30000 })
  await p
    .locator('.answer .excerpt')
    .filter({ hasText: 'Units returned: 125' })
    .first()
    .click({ timeout: 6000 })
  await expect(p.getByRole('dialog')).toContainText('Page 2')
  await expect(p.locator('.highlighted')).toContainText('125')
  expect(errors).toEqual([])
  expect(outside).toEqual([])
})
