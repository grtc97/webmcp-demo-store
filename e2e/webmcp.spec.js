// Tests the WebMCP layer in a real browser. Chromium has no WebMCP, so a stand-in
// `document.modelContext` records the tools the page registers; the tests then call each
// tool's `execute` function the way an agent would and watch the page react.
import { expect, test } from './support.js'

const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

// Runs before the page's own scripts: offers a modelContext that just records registerTool calls.
function installFakeModelContext() {
    document.modelContext = {
        tools: [],
        registerTool(tool) {
            this.tools.push(tool)
        },
    }
}

// Calls a registered tool and returns { isError, data } with the JSON the page sent back.
async function callTool(page, name, args = {}) {
    return page.evaluate(
        async ({ toolName, toolArgs }) => {
            const tool = document.modelContext.tools.find((item) => item.name === toolName)
            const result = await tool.execute(toolArgs)
            return { isError: Boolean(result.isError), data: JSON.parse(result.content[0].text) }
        },
        { toolName: name, toolArgs: args },
    )
}

test.describe('WebMCP tools', () => {
    test.beforeEach(async ({ page }) => {
        await page.addInitScript(installFakeModelContext)
        await page.goto('/')
        await expect(page.locator('.pill')).toContainText('15 tools live')
    })

    test('registers all 15 tools with names, descriptions and schemas', async ({ page }) => {
        const tools = await page.evaluate(() =>
            document.modelContext.tools.map((tool) => ({
                name: tool.name,
                described: Boolean(tool.description),
                objectSchema: tool.inputSchema.type === 'object',
                readOnly: tool.annotations.readOnlyHint,
            })),
        )
        expect(tools).toHaveLength(15)
        expect(tools.every((tool) => tool.described && tool.objectSchema)).toBe(true)
        const writers = tools.filter((tool) => !tool.readOnly).map((tool) => tool.name)
        expect(writers.sort()).toEqual([
            'add_review',
            'add_to_cart',
            'add_to_wishlist',
            'place_order',
            'remove_from_cart',
            'remove_from_wishlist',
            'set_cart_quantity',
        ])
    })

    test('search_products returns a page of summaries and the page shows the search', async ({ page }) => {
        const { isError, data } = await callTool(page, 'search_products', { query: 'earphones' })
        expect(isError).toBe(false)
        expect(data.products.map((product) => product.name)).toEqual(['Wireless ANC Over-Ear Headphones'])
        expect(data.total).toBe(1)
        expect(data.products[0].specs).toBeUndefined()
        await expect(page.locator('article.w-card')).toHaveCount(1)
        await expect(page.getByLabel('Search products')).toHaveValue('earphones')
    })

    test('compare_products opens the compare page', async ({ page }) => {
        const { data } = await callTool(page, 'compare_products', { product_ids: [28, 29] })
        expect(data.best_rated_id).toBe(28)
        await expect(page).toHaveURL(/#\/compare\?ids=28,29/)
        await expect(page.locator('th a')).toHaveText(['Pulse 3 Smartwatch with AMOLED Screen', 'Smart Watch Ultra Max Plus'])
        expect((await callTool(page, 'compare_products', { product_ids: [28] })).isError).toBe(true)
    })

    test('get_reviews and get_product open the product page', async ({ page }) => {
        const { data } = await callTool(page, 'get_reviews', { product_id: 28, sort: 'highest', limit: 2 })
        expect([data.count, data.average, data.reviews.length, data.has_more]).toEqual([3, 4.3, 2, true])
        await expect(page).toHaveURL(/#\/product\/28/)
        await expect(page.locator('.review')).toHaveCount(3)
        await callTool(page, 'get_product', { product_id: 25 })
        await expect(page).toHaveURL(/#\/product\/25/)
    })

    test('add_review refuses personal details, then posts a clean review that shows on the page', async ({ page }) => {
        await callTool(page, 'get_product', { product_id: 3 })
        const refused = await callTool(page, 'add_review', {
            product_id: 3,
            rating: 5,
            text: 'Mail me at asha@example.com for tips.',
            author: 'Asha',
        })
        expect(refused.isError).toBe(true)
        expect(refused.data.error).toMatch(/Reviews are public/)
        const added = await callTool(page, 'add_review', { product_id: 3, rating: 4, text: 'Counts my steps well enough.', author: 'Asha' })
        expect(added.isError).toBe(false)
        await expect(page.locator('.review')).toHaveCount(1)
    })

    test('an agent can fill the cart and place an order, and the page follows along', async ({ page }) => {
        const cart = await callTool(page, 'add_to_cart', { variant_id: 53, quantity: 1 })
        expect(cart.data.item_count).toBe(1)
        await expect(page).toHaveURL(/#\/cart/)
        await expect(page.getByRole('link', { name: /Cart/ })).toContainText('1')

        const refused = await callTool(page, 'place_order', { name: 'Only a name' })
        expect(refused.isError).toBe(true)
        expect(refused.data.error).toMatch(/Missing required details/)

        const placed = await callTool(page, 'place_order', { ...CUSTOMER, idempotency_key: 'browser-key-0001' })
        expect(placed.isError).toBe(false)
        await expect(page).toHaveURL(/#\/orders\?placed=ORD-/)
        await expect(page.getByText(/Order ORD-\w+ placed!/)).toBeVisible()

        const again = await callTool(page, 'place_order', { ...CUSTOMER, idempotency_key: 'browser-key-0001' })
        expect(again.data.id).toBe(placed.data.id)
        expect(again.data.replayed).toBe(true)
        expect((await callTool(page, 'get_orders')).data).toHaveLength(1)
    })

    test('tools report store errors as results instead of throwing', async ({ page }) => {
        expect((await callTool(page, 'get_product', { product_id: 999 })).isError).toBe(true)
        expect((await callTool(page, 'add_to_cart', { variant_id: 1, quantity: 1 })).data.error).toMatch(/out of stock/i)
        expect((await callTool(page, 'search_products', { limit: 51 })).data.error).toMatch(/limit must be between 1 and 50/)
    })
})

test.describe('without WebMCP', () => {
    test('the page says it is not detected and the DevTools helper still works', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('.pill')).toContainText('not detected')
        await expect(page.locator('.hint')).toContainText('storefrontTools')
        const result = await page.evaluate(async () =>
            JSON.parse((await window.storefrontTools.search_products({ query: 'kettle' })).content[0].text),
        )
        expect(result.products.map((product) => product.name)).toEqual(['Stainless Electric Kettle 1.5L'])
    })

    test('an older browser that offers only provideContext is supported', async ({ page }) => {
        await page.addInitScript(() => {
            navigator.modelContext = {
                provided: [],
                provideContext(context) {
                    this.provided = context.tools
                },
            }
        })
        await page.goto('/')
        await expect(page.locator('.pill')).toContainText('15 tools live')
        expect(await page.evaluate(() => navigator.modelContext.provided.length)).toBe(15)
    })
})
