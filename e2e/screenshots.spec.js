// Rewrites the README screenshots in docs/screenshots/. Run: npm run screenshots
// The pictures need an internet connection: the product photos come from Unsplash.
import { mkdirSync } from 'node:fs'

import { MCP_APP_PREVIEW_URL } from '../playwright.config.js'
import { expect, test, waitForPictures } from './support.js'

const OUTPUT_DIR = 'docs/screenshots'
const JPEG_QUALITY = 80
// Themes fade between colours, so wait a moment after a change before taking the picture.
const THEME_SETTLE_MS = 600

mkdirSync(OUTPUT_DIR, { recursive: true })

async function takeScreenshot(page, name, options = {}) {
    await waitForPictures(page)
    await page.waitForTimeout(THEME_SETTLE_MS)
    await page.screenshot({ path: `${OUTPUT_DIR}/${name}.jpg`, type: 'jpeg', quality: JPEG_QUALITY, ...options })
}

test.describe('README screenshots', () => {
    test('shop home', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('article.w-card').first()).toBeVisible()
        await takeScreenshot(page, 'shop-home')
    })

    test('a themed category', async ({ page }) => {
        await page.goto('/')
        await page.locator('.catnav').getByRole('button', { name: 'Sports & Outdoors' }).click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'outdoors')
        await takeScreenshot(page, 'shop-category-theme')
    })

    test('product page with ratings and reviews', async ({ page }) => {
        await page.goto('/#/product/28')
        await page.getByRole('heading', { name: 'Customer reviews' }).scrollIntoViewIfNeeded()
        await expect(page.locator('.review').first()).toBeVisible()
        await takeScreenshot(page, 'shop-product-reviews')
    })

    test('compare page', async ({ page }) => {
        await page.goto('/#/compare?ids=28,29')
        await expect(page.locator('th a')).toHaveCount(2)
        await takeScreenshot(page, 'shop-compare')
    })

    test('AEO score page', async ({ page }) => {
        await page.goto('/#/aeo')
        await expect(page.locator('tr', { hasText: 'Smart Watch Ultra Max Plus' })).toBeVisible()
        await takeScreenshot(page, 'shop-aeo-score')
    })

    test('the shop on a phone', async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
        const page = await context.newPage()
        await page.goto('/')
        await expect(page.locator('article.w-card').first()).toBeVisible()
        await takeScreenshot(page, 'shop-phone')
        await context.close()
    })

    test('MCP App catalog and comparison', async ({ page }) => {
        await page.setViewportSize({ width: 1100, height: 900 })
        await page.goto(MCP_APP_PREVIEW_URL)
        const frame = page.frameLocator('#app')
        await expect(frame.locator('article.w-card').first()).toBeVisible()
        await takeScreenshot(page, 'mcp-app-catalog')

        await page.locator('#chat').selectOption('compare')
        await expect(frame.getByRole('heading', { name: 'Compare products' })).toBeVisible()
        await takeScreenshot(page, 'mcp-app-compare')
    })
})
