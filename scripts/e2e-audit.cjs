const { chromium } = require('playwright')
const assert = require('node:assert/strict')

const url = process.env.APP_URL || 'http://127.0.0.1:4173';

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--disable-gpu', '--no-sandbox'] })
  try {
    for (const viewport of [{ width: 1366, height: 900, name: 'desktop' }, { width: 390, height: 844, name: 'mobile' }]) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.name === 'mobile', isMobile: viewport.name === 'mobile' })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(url)
      await page.getByRole('button', { name: 'Skip to redesign', exact: true }).click()
      await page.getByRole('button', { name: 'Add Load balancer', exact: true }).click()
      await page.getByRole('button', { name: 'Add App server', exact: true }).click()
      await page.getByRole('button', { name: 'Add App server', exact: true }).click()
      await page.getByRole('button', { name: 'Connect to App server', exact: true }).first().click()
      assert.equal(await page.locator('.relation-status').textContent(), '1 relationship edge active')
      assert.equal(await page.locator('.active-connection').count(), 1)
      const dimensions = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight }))
      assert.equal(dimensions.scrollWidth, dimensions.width, `${viewport.name}: horizontal overflow`)
      assert.deepEqual(errors, [], `${viewport.name}: browser errors`)
      console.log(`PASS ${viewport.name}: connect flow, edge visible, no horizontal overflow, no page errors`)
      await page.close()
    }
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
