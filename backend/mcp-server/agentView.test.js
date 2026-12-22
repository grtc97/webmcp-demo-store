import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { createActions, toolResult } from './actions.js'

const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

describe('MCP result text', () => {
    let actions

    beforeEach(() => {
        actions = createActions()
    })

    it('is much shorter than the structured data the MCP App uses', async () => {
        const result = await toolResult(actions, 'search_products', {})
        assert.ok(result.content[0].text.length < JSON.stringify(result.structuredContent).length * 0.9)
        assert.equal(result.structuredContent.categories.length, 9)
    })

    it('leaves out picture links, categories and unrelated cart data', async () => {
        const text = (await toolResult(actions, 'search_products', {})).content[0].text
        const data = JSON.parse(text)
        assert.deepEqual(Object.keys(data), ['view', 'products', 'page'])
        assert.ok(!text.includes('images.unsplash.com'))
        assert.equal(data.categories, undefined)
        assert.equal(data.cart, undefined)
    })

    it('still lets the agent read a product in full, including FAQ and quantities', async () => {
        const data = JSON.parse((await toolResult(actions, 'get_product', { product_id: 28 })).content[0].text)
        assert.equal(data.view, 'product')
        assert.ok(data.product.faq.length >= 1)
        assert.equal(typeof data.product.variants[0].quantity, 'number')
        assert.equal(data.product.images, undefined)
    })

    it('shows the cart in cart views and in confirmation, but not the wishlist', async () => {
        const added = JSON.parse((await toolResult(actions, 'add_to_cart', { variant_id: 4, quantity: 1 })).content[0].text)
        assert.deepEqual(Object.keys(added), ['view', 'cart'])
        assert.equal(added.cart.items[0].image, undefined)

        const placed = JSON.parse((await toolResult(actions, 'place_order', { customer: CUSTOMER, confirmed: true })).content[0].text)
        assert.deepEqual(Object.keys(placed).sort(), ['cart', 'order', 'view'])
        assert.equal(placed.order.customer, undefined)
    })

    it('shows the wishlist only in the wishlist view', async () => {
        const data = JSON.parse((await toolResult(actions, 'add_to_wishlist', { variant_id: 3 })).content[0].text)
        assert.deepEqual(Object.keys(data), ['view', 'wishlist'])
    })

    it('keeps errors as plain text', async () => {
        const result = await toolResult(actions, 'get_product', { product_id: 999 })
        assert.equal(result.isError, true)
        assert.match(result.content[0].text, /Product 999 not found/)
    })

    it('shows the comparison and only the comparison, without picture links', async () => {
        const result = await toolResult(actions, 'compare_products', { product_ids: [28, 29] })
        const data = JSON.parse(result.content[0].text)
        assert.deepEqual(Object.keys(data), ['view', 'comparison'])
        assert.equal(data.comparison.best_rated_id, 28)
        assert.ok(!result.content[0].text.includes('images.unsplash.com'))
        assert.equal(result.structuredContent.view, 'compare')
        assert.equal(result.structuredContent.categories.length, 9)
    })

    it('shows reviews without the product header, and marks a review that was just added', async () => {
        const listed = await toolResult(actions, 'get_reviews', { product_id: 28 })
        const data = JSON.parse(listed.content[0].text)
        assert.deepEqual(Object.keys(data), ['view', 'reviews'])
        assert.equal(data.reviews.count, 3)
        assert.equal(listed.structuredContent.product.name, 'Pulse 3 Smartwatch with AMOLED Screen')
        assert.ok(listed.structuredContent.product.image)

        const added = await toolResult(actions, 'add_review', {
            product_id: 3,
            rating: 4,
            text: 'Counts my steps well enough.',
            author: 'Asha',
        })
        const addedData = JSON.parse(added.content[0].text)
        assert.deepEqual(Object.keys(addedData), ['view', 'reviews', 'added'])
        assert.equal(addedData.added.author, 'Asha')
        assert.equal(addedData.reviews.count, 1)
    })

    it('returns review errors as plain text', async () => {
        const result = await toolResult(actions, 'add_review', {
            product_id: 3,
            rating: 4,
            text: 'Mail me at asha@example.com anytime.',
            author: 'Asha',
        })
        assert.equal(result.isError, true)
        assert.match(result.content[0].text, /Reviews are public/)
    })
})
