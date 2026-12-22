import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createStore } from './store.js'
import { summarizeProduct, summarizeSearchPage } from './searchSummary.js'
import { createToolHandlers } from './tools/handlers.js'

function createSeedStore() {
    const memory = new Map()
    return createStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
}

describe('search summary', () => {
    const store = createSeedStore()

    it('keeps only what an agent needs to choose a product', () => {
        const summary = summarizeProduct(store.getProduct(28))
        assert.deepEqual(Object.keys(summary), [
            'id',
            'name',
            'category',
            'image',
            'price_from',
            'status',
            'rating_average',
            'rating_count',
            'variants',
        ])
        assert.deepEqual(Object.keys(summary.variants[0]), ['id', 'label', 'price', 'status'])
        assert.equal(JSON.stringify(summary).includes('faq'), false)
    })

    it('keeps the paging fields next to the summaries', () => {
        const page = summarizeSearchPage(store.searchPage({ limit: 2 }))
        assert.equal(page.products.length, 2)
        assert.deepEqual([page.total, page.offset, page.limit, page.has_more], [29, 0, 2, true])
    })

    it('is what the search_products tool handler returns', () => {
        const page = createToolHandlers(store).search_products({ query: 'kettle' })
        assert.equal(page.total, 1)
        assert.equal(page.products[0].specs, undefined)
        assert.equal(page.products[0].variants[0].quantity, undefined)
    })

    it('is at least 40% smaller than the full result', () => {
        const full = JSON.stringify(store.searchPage()).length
        const short = JSON.stringify(summarizeSearchPage(store.searchPage())).length
        assert.ok(short < full * 0.6, `${short} vs ${full}`)
    })
})
