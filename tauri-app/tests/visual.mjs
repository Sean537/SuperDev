import { chromium } from 'playwright'
import { preview } from 'vite'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const root = resolve('../build-release/webshots')
mkdirSync(root, { recursive: true })
const server = await preview({ preview: { port: 15483, strictPort: true, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 300))
  })
  page.setDefaultTimeout(5000)
  await page.goto('http://127.0.0.1:15483')
  const shot = async (name) => {
    await page.waitForTimeout(700)
    await page.screenshot({ path: root + '/' + name + '.png' })
  }
  await shot('intro')
  await page.click('#skip')
  await shot('welcome')
  await page.click('.menurow [data-act=settings]')
  await page.waitForSelector('.mini .cm-editor')
  await shot('settings')
  await page.click('[data-page=defaults]')
  await page.waitForSelector('.mini .cm-editor')
  await shot('defaults')
  await page.keyboard.press('Escape')
  for (let k of ['cpp', 'py']) {
    await page.click('.toolrow [data-act=new]')
    await page.click('[data-new=' + k + ']')
    await page.waitForSelector('.editor .cm-editor')
  }
  await page.click('.focused [data-act=split]')
  await page.waitForSelector('.split')
  await shot('split')
  assert.equal(await page.locator('.editor .cm-editor').count(), 2)
  await page.click('.focused [data-act=split]')
  await page.click('.nav[data-act=tools]')
  await shot('tools')
  await page.click('.toolrow [data-act=new]')
  await page.click('[data-new=html]')
  await page.click('.toolrow [data-act=preview]')
  await shot('preview')
  await page.locator('.focused .editor .cm-content').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('<h1>Responsive preview</h1>')
  await page.frameLocator('iframe').getByText('Responsive preview').waitFor()
  await page.keyboard.press('Control+z')
  await page.frameLocator('iframe').getByText('Hello, Web!').waitFor()
  await page.setViewportSize({ width: 924, height: 670 })
  await shot('narrow')
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
  await server.close()
}
