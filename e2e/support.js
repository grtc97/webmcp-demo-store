// A test that also fails when the page throws or logs an error. Missing pictures are
// ignored: the demo photos come from Unsplash, so an offline run cannot load them.
import { expect, test as base } from '@playwright/test'

const IGNORED_ERRORS = /Failed to load resource|net::ERR_/

export const test = base.extend({
    page: async ({ page }, use) => {
        const errors = []
        page.on('pageerror', (error) => errors.push(`page error: ${error.message}`))
        page.on('console', (message) => {
            if (message.type() === 'error' && !IGNORED_ERRORS.test(message.text())) {
                errors.push(`console error: ${message.text()}`)
            }
        })
        await use(page)
        expect(errors, 'the page logged errors').toEqual([])
    },
})

export { expect }

// Waits until every picture on the page has loaded or failed, so screenshots do not catch half-loaded images.
export async function waitForPictures(page, timeoutMs = 8000) {
    await page.evaluate(
        (limit) =>
            Promise.race([
                Promise.all(
                    Array.from(document.images, (image) =>
                        image.complete ? null : new Promise((done) => (image.onload = image.onerror = done)),
                    ),
                ),
                new Promise((done) => setTimeout(done, limit)),
            ]),
        timeoutMs,
    )
}
