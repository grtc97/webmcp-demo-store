import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createStore } from '../store.js'
import seedProducts from '../products.json' with { type: 'json' }
import {
    ATTRIBUTES_BY_CATEGORY,
    evaluateDiscoverability,
    formatDiscoverabilityReport,
    pearson,
    scoreProductDiscoverability,
} from './discoverability.js'

function createSeedStore() {
    const memory = new Map()
    return createStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
}

describe('discoverability', () => {
    const store = createSeedStore()
    const report = evaluateDiscoverability(store)
    const byName = (name) => report.rows.find((row) => row.name === name)

    it('asks questions for every category in the catalog', () => {
        const categories = new Set(seedProducts.map((product) => product.category))
        for (const category of categories) {
            assert.ok(ATTRIBUTES_BY_CATEGORY[category]?.length > 0, `no questions for ${category}`)
        }
    })

    it('scores all 29 products with found plus missing equal to asked', () => {
        assert.equal(report.rows.length, 29)
        for (const row of report.rows) {
            assert.equal(row.found + row.missing.length, row.asked)
            assert.ok(row.rate >= 0 && row.rate <= 1)
        }
    })

    it('finds the well-described watch more often than the vague one', () => {
        const described = byName('Pulse 3 Smartwatch with AMOLED Screen')
        const vague = byName('Smart Watch Ultra Max Plus')
        assert.ok(described.rate > vague.rate, `${described.rate} vs ${vague.rate}`)
        assert.ok(vague.missing.includes('warranty'))
    })

    it('shows that a higher AEO score goes with being found more often', () => {
        assert.ok(report.correlation > 0.3, `correlation is ${report.correlation}`)
    })

    it('reports a product whose data lacks an attribute as missing it', () => {
        const wallet = seedProducts.find((product) => product.name === 'Genuine Leather Bifold Wallet')
        const row = scoreProductDiscoverability(store, { ...store.getProduct(wallet.id) })
        assert.ok(row.missing.includes('fabric'))
    })

    it('counts a question as found only when the product is on the first page', () => {
        const stub = { search: () => Array.from({ length: 12 }, (_, index) => ({ id: index + 1 })) }
        const product = { id: 11, name: 'Late', category: 'Reading', specs: {}, description: '', faq: [] }
        assert.equal(scoreProductDiscoverability(stub, product).found, 0)
        assert.equal(scoreProductDiscoverability(stub, { ...product, id: 3 }).found, 3)
    })

    it('computes the correlation of two lists', () => {
        assert.equal(pearson([1, 2, 3], [2, 4, 6]), 1)
        assert.equal(pearson([1, 2, 3], [6, 4, 2]), -1)
        assert.equal(pearson([1, 1, 1], [1, 2, 3]), 0)
        assert.equal(pearson([], []), 0)
    })

    it('prints one line per product and a summary line', () => {
        const lines = formatDiscoverabilityReport(report).split('\n')
        assert.equal(lines.length, 30)
        assert.match(lines.at(-1), /^products 29 \| questions found \d+% \| correlation with AEO score -?\d\.\d\d$/)
    })
})
