import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { createDemoStore } from './actions.js'
import { CATALOG_URI, PRODUCT_URI_PREFIX, createResources } from './resources.js'

const parse = (result) => JSON.parse(result.contents[0].text)

describe('MCP resources', () => {
    let store
    let resources
    beforeEach(() => {
        store = createDemoStore()
        resources = createResources(store)
    })

    it('describes the shop: product count and each category with its price range', () => {
        const result = resources.readCatalog()
        assert.deepEqual([result.contents[0].uri, result.contents[0].mimeType], [CATALOG_URI, 'application/json'])
        const catalog = parse(result)
        assert.equal(catalog.total_products, 29)
        assert.equal(catalog.categories.length, 9)
        const office = catalog.categories.find((category) => category.name === 'Office & Stationery')
        assert.deepEqual([office.products, office.price_from, office.price_to], [3, 199, 449])
    })

    it('reads one product with specs, FAQ and quantities, without picture links', () => {
        const product = parse(resources.readProduct(`${PRODUCT_URI_PREFIX}28`, '28'))
        assert.equal(product.name, 'Pulse 3 Smartwatch with AMOLED Screen')
        assert.ok(product.faq.length >= 1 && Object.keys(product.specs).length >= 5)
        assert.equal(typeof product.variants[0].quantity, 'number')
        assert.equal(product.image, undefined)
        assert.deepEqual([product.rating_average, product.rating_count], [4.3, 3])
        assert.equal(product.images, undefined)
    })

    it('refuses an unknown or malformed product id', () => {
        assert.throws(() => resources.readProduct('shopchrem://products/999', '999'), /Product 999 not found/)
        assert.throws(() => resources.readProduct('shopchrem://products/abc', 'abc'), /must be an integer/)
    })

    it('lists every product with its address', () => {
        const listed = resources.listProducts()
        assert.equal(listed.length, 29)
        assert.ok(listed.every((entry) => entry.uri.startsWith(PRODUCT_URI_PREFIX) && entry.mimeType === 'application/json'))
        assert.deepEqual(
            listed.map((entry) => entry.name),
            [...listed.map((entry) => entry.name)].sort((a, b) => a.localeCompare(b)),
        )
    })

    it('reflects the stock of the shop it reads from', () => {
        const before = parse(resources.readProduct('x', '2')).variants[0].quantity
        store.addToCart(4, 2)
        store.placeOrder({ name: 'A', email: 'a@b.co', phone: '9999999', address: 'x', city: 'y', postal_code: '1' })
        assert.equal(parse(resources.readProduct('x', '2')).variants[0].quantity, before - 2)
    })

    describe('suggestions', () => {
        it('suggests product ids that start with the typed digits, in numeric order', () => {
            assert.deepEqual(resources.suggestProductIds('2').slice(0, 4), ['2', '20', '21', '22'])
            assert.deepEqual(resources.suggestProductIds('28'), ['28'])
            assert.equal(resources.suggestProductIds('').length, 20)
            assert.deepEqual(resources.suggestProductIds('99'), [])
            assert.deepEqual(resources.suggestProductIds(undefined).slice(0, 2), ['1', '2'])
        })

        it('suggests product and category names that contain the typed text, ignoring case', () => {
            const suggestions = resources.suggestItems('HEAD')
            assert.ok(suggestions.includes('Wireless ANC Over-Ear Headphones'))
            assert.ok(suggestions.every((name) => name.toLowerCase().includes('head')))
            assert.ok(resources.suggestItems('stationery').includes('Office & Stationery'))
        })

        it('puts names that start with the typed text first, and limits the list', () => {
            const suggestions = resources.suggestItems('s')
            assert.ok(suggestions.length <= 20)
            const firstWithoutPrefix = suggestions.findIndex((name) => !name.toLowerCase().startsWith('s'))
            const lastWithPrefix = suggestions.map((name) => name.toLowerCase().startsWith('s')).lastIndexOf(true)
            assert.ok(firstWithoutPrefix === -1 || firstWithoutPrefix > lastWithPrefix)
        })

        it('gives no suggestions for text that matches nothing, and all of a kind for empty text', () => {
            assert.deepEqual(resources.suggestItems('zzzzzz'), [])
            assert.equal(resources.suggestItems('').length, 20)
        })
    })
})
