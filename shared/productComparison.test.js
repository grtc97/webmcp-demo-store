import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildComparison } from './productComparison.js'

function makeProduct(overrides) {
    return {
        id: 1,
        name: 'Item',
        category: 'Misc',
        status: 'in_stock',
        specs: {},
        faq: [],
        variants: [{ id: 1, label: 'Black', price: 100, status: 'in_stock', quantity: 9 }],
        rating_average: null,
        rating_count: 0,
        ...overrides,
    }
}

describe('product comparison', () => {
    const watch = makeProduct({
        id: 28,
        name: 'Pulse',
        specs: { battery: '10 days', gps: 'Built-in' },
        faq: [{}, {}],
        rating_average: 4.3,
        rating_count: 3,
        variants: [
            { id: 1, label: 'Black', price: 4799, status: 'in_stock', quantity: 21 },
            { id: 2, label: 'Blue', price: 4999, status: 'low_stock', quantity: 4 },
        ],
    })
    const other = makeProduct({
        id: 29,
        name: 'Ultra',
        specs: { battery: 'Long lasting', display: 'HD' },
        rating_average: 2.5,
        rating_count: 2,
    })

    it('gives each product a short card with its price range, stock, rating and FAQ count', () => {
        const { products } = buildComparison([watch, other])
        assert.deepEqual(products[0], {
            id: 28,
            name: 'Pulse',
            category: 'Misc',
            price_from: 4799,
            price_to: 4999,
            status: 'in_stock',
            rating_average: 4.3,
            rating_count: 3,
            faq_count: 2,
            variants: [
                { id: 1, label: 'Black', price: 4799, status: 'in_stock' },
                { id: 2, label: 'Blue', price: 4999, status: 'low_stock' },
            ],
        })
        assert.equal(products[1].faq_count, 0)
    })

    it('lines up every specification, with null where a product does not list it', () => {
        const { specs } = buildComparison([watch, other])
        assert.deepEqual(specs, [
            { name: 'battery', values: ['10 days', 'Long lasting'] },
            { name: 'gps', values: ['Built-in', null] },
            { name: 'display', values: [null, 'HD'] },
        ])
    })

    it('writes specification names with spaces', () => {
        const { specs } = buildComparison([makeProduct({ specs: { water_resistance: '5 ATM' } }), makeProduct({ id: 2 })])
        assert.equal(specs[0].name, 'water resistance')
    })

    it('names the cheapest product only when one product is cheaper than all the others', () => {
        assert.equal(buildComparison([watch, other]).cheapest_id, 29)
        assert.equal(buildComparison([watch, other]).best_rated_id, 28)
    })

    it('names nobody as the cheapest when the lowest price is shared', () => {
        assert.equal(buildComparison([makeProduct({ id: 5 }), makeProduct({ id: 6 })]).cheapest_id, null)
        const dearer = makeProduct({ id: 7, variants: [{ id: 3, label: 'Black', price: 500, status: 'in_stock' }] })
        assert.equal(buildComparison([makeProduct({ id: 5 }), makeProduct({ id: 6 }), dearer]).cheapest_id, null)
        assert.equal(buildComparison([makeProduct({ id: 5 }), dearer]).cheapest_id, 5)
    })

    it('breaks a rating tie by the number of reviews, and has no best rated when nothing is reviewed', () => {
        const few = makeProduct({ id: 1, rating_average: 4, rating_count: 1 })
        const many = makeProduct({ id: 2, rating_average: 4, rating_count: 5 })
        assert.equal(buildComparison([few, many]).best_rated_id, 2)
        assert.equal(buildComparison([makeProduct({ id: 1 }), makeProduct({ id: 2 })]).best_rated_id, null)
    })

    it('copes with products that have no specifications at all', () => {
        const { specs } = buildComparison([makeProduct({ specs: undefined }), makeProduct({ id: 2, specs: undefined })])
        assert.deepEqual(specs, [])
    })
})
