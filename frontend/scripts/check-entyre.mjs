import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'

const scenarios = JSON.parse(await readFile('entyre/scenarios.json', 'utf8'))
const basePath = (process.env.PAGES_BASE_PATH || '/').replace(/\/+$/, '')
const origin = 'http://127.0.0.1:4332'
const fixture = origin + '/__entyre_check__'
const server = await preview({ mode: 'static', preview: { host: '127.0.0.1', port: 4332, strictPort: true } })
let browser
try {
  console.log('Launching Chromium for ENTYRE at ' + basePath + '/entyre/')
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage()
  const requests = []
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const charts = page.frameLocator('iframe').locator('article svg:has(path)')
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.includes('/api/')) requests.push(req.url())
  })
  await page.route(fixture, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe width="1080" height="720" src="${basePath}/entyre/"></iframe>`,
    }),
  )
  await page.goto(fixture)
  const frame = page.frameLocator('iframe')
  const click = (name) => frame.getByRole('button', { name, exact: true }).click()
  const names = frame.locator('.bar span')
  const profiles = {
    Equal: 'Equal',
    Hier: 'Hierarchy',
    Econ: 'Economic',
    Enviro: 'Environmental',
    Tech: 'Technological',
  }
  await expect(names.first()).toHaveText('ELT in Cement kiln', { timeout: 15000 })
  for (const region of ['G', 'L']) {
    await click(region === 'G' ? 'Global' : 'Local')
    for (const [key, name] of Object.entries(profiles)) {
      await click(name)
      await expect(charts).toHaveCount(2)
      await expect(names).toHaveText(scenarios[key + '_' + region].ranking.map((a) => a.name))
    }
  }
  await click('Equal')
  const score = frame.locator('.bar strong').first()
  const before = await score.innerText()
  await frame.getByRole('slider').first().press('End')
  await expect(score).not.toHaveText(before, { timeout: 120000 })
  await click('Reset')
  await expect(score).toHaveText(before)
  for (const value of ['1', '2']) {
    await frame.locator('select').selectOption(value)
    await expect(names).toHaveCount(7, { timeout: 15000 })
  }
  await click('Sensitivity')
  await expect(frame.locator('tbody tr')).toHaveCount(34, { timeout: 15000 })
  await expect(charts).toHaveCount(3)
  await frame.getByLabel('Sensitivity criterion').selectOption('5')
  await expect(frame.getByLabel('Sensitivity criterion')).toHaveValue('5')
  await click('Robustness')
  await expect(names).toHaveCount(7, { timeout: 30000 })
  await expect(charts).toHaveCount(2)
  await click('Scenario Comparison')
  await expect(charts).toHaveCount(1)
  await click('Data')
  await expect(frame.locator('tbody tr')).toHaveCount(34)
  await expect(frame.getByRole('button', { name: /export|download/i })).toHaveCount(0)
  await expect(frame.locator('a[download]')).toHaveCount(0)
  await page.locator('iframe').evaluate((el) => (el.width = '360'))
  await expect.poll(() => frame.locator('body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(errors).toEqual([])
  expect(requests).toEqual([])
  console.log('ENTYRE iframe checks passed')
} finally {
  await browser?.close()
  await server.close()
}
