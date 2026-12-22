// Tests the MCP App in a real browser through the preview page, which stands in for a chat
// host: it answers the app's messages and runs the tools on the real actions.
import { MCP_APP_PREVIEW_URL } from '../playwright.config.js'
import { expect, test } from './support.js'

const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

test.describe('MCP App', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto(MCP_APP_PREVIEW_URL)
    })

    const app = (page) => page.frameLocator('#app')

    test('opens on the first page of products, with ratings, and pages forward', async ({ page }) => {
        const frame = app(page)
        await expect(frame.getByRole('heading', { name: /ShopChrem/ })).toBeVisible()
        await expect(frame.getByText('Showing 1–10 of 29 products')).toBeVisible()
        await expect(frame.locator('article.w-card')).toHaveCount(10)
        await expect(frame.getByRole('img', { name: /Rated .* out of 5/ }).first()).toBeVisible()
        await frame.getByRole('button', { name: 'Next' }).click()
        await expect(frame.getByText('Showing 11–20 of 29 products')).toBeVisible()
        await frame.getByRole('button', { name: 'Previous' }).click()
        await expect(frame.getByText('Showing 1–10 of 29 products')).toBeVisible()
    })

    test('a search with a synonym narrows the list to one product', async ({ page }) => {
        const frame = app(page)
        await frame.getByLabel('Search').fill('earphones')
        await frame.getByRole('button', { name: 'Search', exact: true }).click()
        await expect(frame.getByText('Showing 1–1 of 1 products')).toBeVisible()
        await expect(frame.locator('article.w-card')).toContainText('Wireless ANC Over-Ear Headphones')
    })

    test('a product opens with its rating and reviews, and a review can be written', async ({ page }) => {
        const frame = app(page)
        await frame.getByLabel('Search').fill('earphones')
        await frame.getByRole('button', { name: 'Search', exact: true }).click()
        await frame.getByRole('button', { name: 'View options' }).click()
        await expect(frame.getByRole('heading', { name: 'Wireless ANC Over-Ear Headphones' })).toBeVisible()
        await frame.getByRole('button', { name: 'Reviews (3)' }).click()

        await expect(frame.getByText('The sample reviews in this demo are fictional.')).toBeVisible()
        await expect(frame.locator('.review')).toHaveCount(3)

        await frame.getByLabel('First name').fill('Asha')
        await frame.getByLabel('Your review').fill('Mail me at asha@example.com for tips.')
        await frame.getByRole('button', { name: 'Submit review' }).click()
        await expect(frame.getByRole('alert')).toContainText('Reviews are public')

        await frame.getByLabel('Your review').fill('Quiet on my commute.')
        await frame.getByRole('button', { name: 'Submit review' }).click()
        await expect(frame.getByText('Thank you, your review was added.')).toBeVisible()
        await expect(frame.locator('.review')).toHaveCount(4)
        await expect(frame.locator('.review.new')).toContainText('Asha')
        await expect(frame.getByLabel('Your review')).toHaveValue('')
    })

    test('the compare view shows two watches side by side', async ({ page }) => {
        await page.locator('#chat').selectOption('compare')
        const frame = app(page)
        await expect(frame.getByRole('heading', { name: 'Compare products' })).toBeVisible()
        await expect(frame.locator('th button')).toHaveText(['Pulse 3 Smartwatch with AMOLED Screen', 'Smart Watch Ultra Max Plus'])
        await expect(frame.locator('tr', { hasText: 'gps' })).toContainText('—')
        await expect(frame.getByText('Best rated')).toBeVisible()
        await expect(frame.getByText('Lowest price')).toHaveCount(0)
    })

    test('the reviews view opens from the host and pages through reviews', async ({ page }) => {
        await page.locator('#chat').selectOption('reviews')
        const frame = app(page)
        await expect(frame.getByRole('heading', { name: /Reviews: Pulse 3/ })).toBeVisible()
        await expect(frame.locator('.review')).toHaveCount(3)
    })

    test('a customer can add to the cart, check out and get a demo order', async ({ page }) => {
        const frame = app(page)
        await frame.getByLabel('Search').fill('notebook')
        await frame.getByRole('button', { name: 'Search', exact: true }).click()
        await frame
            .locator('article.w-card', { hasText: 'Hardcover Ruled Notebook A5' })
            .getByRole('button', { name: 'View options' })
            .click()
        await frame.getByRole('button', { name: 'Add to cart' }).click()
        await expect(frame.getByRole('button', { name: 'Cart (1)' })).toBeVisible()
        await frame.getByRole('button', { name: 'Continue to checkout' }).click()

        await expect(frame.getByRole('button', { name: 'Place demo order' })).toBeDisabled()
        for (const [label, value] of [
            ['Full name', CUSTOMER.name],
            ['Email', CUSTOMER.email],
            ['Phone', CUSTOMER.phone],
            ['Address', CUSTOMER.address],
            ['City', CUSTOMER.city],
            ['Postal code', CUSTOMER.postal_code],
        ]) {
            await frame.getByLabel(label, { exact: true }).fill(value)
        }
        await frame.getByLabel(/I reviewed this cart/).check()
        await frame.getByRole('button', { name: 'Place demo order' }).click()
        await expect(frame.getByRole('heading', { name: 'Demo order placed' })).toBeVisible()
        await expect(frame.getByText(/ORD-\w+/).first()).toBeVisible()
        // The customer's details are never shown back in the order.
        await expect(frame.getByText('asha@example.com')).toHaveCount(0)
    })

    test('the host can ask for the cart, wishlist and orders views', async ({ page }) => {
        const frame = app(page)
        for (const [choice, heading] of [
            ['cart', 'Your cart'],
            ['wishlist', 'Wishlist'],
            ['orders', 'Orders'],
        ]) {
            await page.locator('#chat').selectOption(choice)
            await expect(frame.getByRole('heading', { name: heading, exact: true })).toBeVisible()
        }
    })
})
