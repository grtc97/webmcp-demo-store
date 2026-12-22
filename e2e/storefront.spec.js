import { expect, test } from './support.js'

const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

test.describe('shop pages', () => {
    test('home shows every product, the brand and the WebMCP status', async ({ page }) => {
        await page.goto('/')
        await expect(page).toHaveTitle(/ShopChrem/)
        await expect(page.locator('.brand')).toContainText('ShopChrem')
        await expect(page.locator('article.w-card')).toHaveCount(29)
        await expect(page.locator('.pill')).toContainText('not detected')
    })

    test('search finds products through synonyms and filler words', async ({ page }) => {
        await page.goto('/')
        await page.getByLabel('Search products').fill('earphones')
        await page.getByLabel('Search products').press('Enter')
        await expect(page.locator('article.w-card')).toHaveCount(1)
        await expect(page.locator('article.w-card')).toContainText('Wireless ANC Over-Ear Headphones')

        await page.getByLabel('Search products').fill('hedphones')
        await page.getByLabel('Search products').press('Enter')
        await expect(page.locator('article.w-card')).toHaveCount(1)
        await expect(page.locator('article.w-card')).toContainText('Wireless ANC Over-Ear Headphones')

        await page.getByLabel('Search products').fill('shoes for running')
        await page.getByLabel('Search products').press('Enter')
        await expect(page.locator('article.w-card').first()).toContainText('Daily Running Sneakers')
    })

    test('choosing a category re-skins the whole store', async ({ page }) => {
        await page.goto('/')
        await page.locator('.catnav').getByRole('button', { name: 'Tech & Gadgets' }).click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'tech')
        await page.locator('.catnav').getByRole('button', { name: 'Apparel' }).click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'apparel')
        await page.locator('.catnav').getByRole('button', { name: 'Office & Stationery' }).click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'office')
        await expect(page.locator('article.w-card')).toHaveCount(3)
    })

    test('sorting by top rated puts the best-reviewed product first', async ({ page }) => {
        await page.goto('/')
        await page.getByLabel('Sort').selectOption('rating')
        await expect(page.locator('article.w-card').first()).toContainText('Hardcover Ruled Notebook A5')
    })

    test('an unknown product shows a message instead of a blank page', async ({ page }) => {
        await page.goto('/#/product/999')
        await expect(page.getByText('Product not found')).toBeVisible()
    })
})

test.describe('reviews', () => {
    test('a product page shows its rating and the fictional sample reviews', async ({ page }) => {
        await page.goto('/#/product/28')
        await expect(page.getByRole('heading', { name: 'Customer reviews' })).toBeVisible()
        await expect(page.getByText('fictional samples')).toBeVisible()
        await expect(page.getByRole('img', { name: 'Rated 4.3 out of 5 from 3 reviews' }).first()).toBeVisible()
        await expect(page.locator('.review')).toHaveCount(3)
    })

    test('a review can be written, and personal details are refused', async ({ page }) => {
        await page.goto('/#/product/3')
        await expect(page.getByText('No reviews yet')).toBeVisible()
        const form = page.getByRole('form', { name: 'Write a review' })

        await form.getByLabel('First name').fill('Asha')
        await form.getByLabel('Your review').fill('Mail me at asha@example.com for tips.')
        await form.getByRole('button', { name: 'Submit review' }).click()
        await expect(page.locator('.toast')).toContainText('Reviews are public')
        await expect(page.locator('.review')).toHaveCount(0)

        await form.getByLabel('Your review').fill('Counts my steps well enough.')
        await form.getByLabel('Rating').selectOption('4')
        await form.getByRole('button', { name: 'Submit review' }).click()
        await expect(page.locator('.toast')).toContainText('Review added')
        await expect(page.locator('.review')).toHaveCount(1)
        await expect(page.locator('.review')).toContainText('Asha')
        await expect(page.getByRole('img', { name: 'Rated 4 out of 5 from 1 review' }).first()).toBeVisible()
        await expect(form.getByLabel('Your review')).toHaveValue('')
    })

    test('the same author cannot review a product twice', async ({ page }) => {
        await page.goto('/#/product/3')
        const form = page.getByRole('form', { name: 'Write a review' })
        for (const expected of ['Review added', 'already reviewed']) {
            await form.getByLabel('First name').fill('Asha')
            await form.getByLabel('Your review').fill('Counts my steps well enough.')
            await form.getByRole('button', { name: 'Submit review' }).click()
            await expect(page.locator('.toast')).toContainText(expected)
        }
        await expect(page.locator('.review')).toHaveCount(1)
    })
})

test.describe('compare and AEO pages', () => {
    test('the compare page shows two watches side by side, with a dash for a missing spec', async ({ page }) => {
        await page.goto('/#/compare?ids=28,29')
        await expect(page.getByRole('heading', { name: 'Compare products' })).toBeVisible()
        await expect(page.locator('th a')).toHaveText(['Pulse 3 Smartwatch with AMOLED Screen', 'Smart Watch Ultra Max Plus'])
        const gpsRow = page.locator('tr', { hasText: 'gps' })
        await expect(gpsRow).toContainText('Built-in')
        await expect(gpsRow).toContainText('—')
        await expect(page.getByText('Best rated')).toBeVisible()
        // Both watches cost the same, so neither is "the lowest price".
        await expect(page.getByText('Lowest price')).toHaveCount(0)
    })

    test('the compare page marks the lowest price when one product is cheapest', async ({ page }) => {
        await page.goto('/#/compare?ids=2,4')
        await expect(page.getByText('Lowest price')).toHaveCount(1)
        await expect(page.locator('tr', { hasText: 'Price' }).first()).toContainText('Lowest price')
    })

    test('a bad comparison explains what is wrong', async ({ page }) => {
        await page.goto('/#/compare?ids=1')
        await expect(page.getByText('between 2 and 4')).toBeVisible()
        await page.goto('/#/compare?ids=1,1')
        await expect(page.getByText('only once')).toBeVisible()
    })

    test('the product page links to a comparison with similar products', async ({ page }) => {
        await page.goto('/#/product/28')
        await page.getByRole('link', { name: 'Compare with similar products' }).click()
        await expect(page.getByRole('heading', { name: 'Compare products' })).toBeVisible()
        await expect(page.locator('th a').first()).toContainText('Pulse 3')
    })

    test('the AEO score page rates the two demo watches far apart', async ({ page }) => {
        await page.goto('/#/aeo')
        await expect(page.locator('tr', { hasText: 'Pulse 3 Smartwatch' })).toContainText('Strong')
        await expect(page.locator('tr', { hasText: 'Smart Watch Ultra Max Plus' })).toContainText('Weak')
    })
})

test.describe('buying', () => {
    test('add to cart, check out and see the order, with stock reduced', async ({ page }) => {
        await page.goto('/#/product/25')
        await page.getByRole('button', { name: 'Add to cart' }).click()
        await expect(page.locator('.toast')).toContainText('Added to cart')

        await page.getByRole('link', { name: /Cart/ }).click()
        await expect(page.getByText('Hardcover Ruled Notebook A5')).toBeVisible()
        await page.getByRole('link', { name: 'Go to checkout' }).click()

        await page.getByLabel('Full name').fill(CUSTOMER.name)
        await page.getByLabel('Email').fill(CUSTOMER.email)
        await page.getByLabel('Phone').fill(CUSTOMER.phone)
        await page.getByLabel('Street address').fill(CUSTOMER.address)
        await page.getByLabel('City').fill(CUSTOMER.city)
        await page.getByLabel('Postal code').fill(CUSTOMER.postal_code)
        await page.getByRole('button', { name: /Place order/ }).click()

        await expect(page).toHaveURL(/#\/orders\?placed=ORD-/)
        await expect(page.getByText(/Order ORD-\w+ placed!/)).toBeVisible()
        await expect(page.getByText('Ship to Asha Rao')).toBeVisible()
    })

    test('checkout refuses missing details and keeps the cart', async ({ page }) => {
        await page.goto('/#/product/25')
        await page.getByRole('button', { name: 'Add to cart' }).click()
        await page.goto('/#/checkout')
        await page.getByLabel('Full name').fill('Asha')
        await page.getByRole('button', { name: /Place order/ }).click()
        await expect(page.locator('p.error')).toContainText('Missing required details')
        await page.goto('/#/cart')
        await expect(page.getByText('Hardcover Ruled Notebook A5')).toBeVisible()
    })

    test('the wishlist heart saves a product and the wishlist page shows it', async ({ page }) => {
        await page.goto('/')
        await page.getByLabel('Search products').fill('kettle')
        await page.getByLabel('Search products').press('Enter')
        await page.getByRole('button', { name: 'Add to wishlist' }).click()
        await expect(page.locator('.toast')).toContainText('Saved to wishlist')
        await page.getByRole('link', { name: /Wishlist/ }).click()
        await expect(page.getByText('Stainless Electric Kettle 1.5L')).toBeVisible()
    })

    test('the ?reset address restores the sample data', async ({ page }) => {
        await page.goto('/#/product/3')
        await page.getByRole('form', { name: 'Write a review' }).getByLabel('First name').fill('Asha')
        await page.getByRole('form', { name: 'Write a review' }).getByLabel('Your review').fill('Counts my steps well enough.')
        await page.getByRole('button', { name: 'Submit review' }).click()
        await expect(page.locator('.review')).toHaveCount(1)
        await page.goto('/?reset#/product/3')
        await expect(page.getByText('No reviews yet')).toBeVisible()
    })
})

test.describe('small screens', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('the home page fits a phone without sideways scrolling', async ({ page }) => {
        await page.goto('/')
        await expect(page.getByLabel('Search products')).toBeVisible()
        await expect(page.locator('article.w-card').first()).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, 'the page is wider than the screen').toBeLessThanOrEqual(1)
    })

    test('the compare and product pages fit a phone too', async ({ page }) => {
        for (const path of ['/#/product/28', '/#/compare?ids=28,29', '/#/cart']) {
            await page.goto(path)
            await page.waitForTimeout(200)
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
            expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(1)
        }
    })
})
