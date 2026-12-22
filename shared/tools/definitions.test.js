import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { z } from 'zod'

import { createMcpToolDefinitions, webToolDefinitions } from './definitions.js'

describe('tool definitions', () => {
    it('exposes 15 web tools and 16 MCP tools (show_checkout is MCP only)', () => {
        const webNames = webToolDefinitions.map((tool) => tool.name)
        const mcpNames = createMcpToolDefinitions(z).map((tool) => tool.name)
        assert.equal(webNames.length, 15)
        assert.equal(mcpNames.length, 16)
        assert.ok(mcpNames.includes('show_checkout'))
        assert.ok(!webNames.includes('show_checkout'))
    })

    it('gives every tool a description', () => {
        for (const tool of webToolDefinitions) {
            assert.ok(tool.description, `${tool.name} has no web description`)
        }
        for (const tool of createMcpToolDefinitions(z)) {
            assert.ok(tool.title && tool.description, `${tool.name} has no title or description`)
        }
    })

    it('has no tool that edits products, stock or the catalog', () => {
        const names = createMcpToolDefinitions(z).map((tool) => tool.name)
        assert.ok(names.every((name) => !/^(create|update|delete|edit|set_stock)/.test(name)))
    })

    it('requires explicit confirmation to place an MCP order', () => {
        const placeOrder = createMcpToolDefinitions(z).find((tool) => tool.name === 'place_order')
        const schema = z.object(placeOrder.inputSchema)
        const customer = { name: 'A', email: 'a@b.co', phone: '9999999', address: 'x', city: 'y', postal_code: '1' }
        assert.equal(schema.safeParse({ customer, confirmed: false }).success, false)
        assert.equal(schema.safeParse({ customer, confirmed: true }).success, true)
    })

    it('lets agents page through search results', () => {
        const search = createMcpToolDefinitions(z).find((tool) => tool.name === 'search_products')
        const schema = z.object(search.inputSchema)
        assert.equal(schema.safeParse({ limit: 50, offset: 10 }).success, true)
        assert.equal(schema.safeParse({ limit: 51 }).success, false)
        assert.equal(schema.safeParse({ limit: 0 }).success, false)
        assert.equal(schema.safeParse({ offset: -1 }).success, false)

        const webSearch = webToolDefinitions.find((tool) => tool.name === 'search_products')
        assert.ok(webSearch.properties.limit && webSearch.properties.offset)
        assert.match(webSearch.description, /has_more/)
    })

    it('accepts an optional idempotency key on place_order and refuses a malformed one', () => {
        const placeOrder = createMcpToolDefinitions(z).find((tool) => tool.name === 'place_order')
        const schema = z.object(placeOrder.inputSchema)
        const customer = { name: 'A', email: 'a@b.co', phone: '9999999', address: 'x', city: 'y', postal_code: '1' }
        assert.equal(schema.safeParse({ customer, confirmed: true }).success, true)
        assert.equal(schema.safeParse({ customer, confirmed: true, idempotency_key: 'retry-key-0001' }).success, true)
        assert.equal(schema.safeParse({ customer, confirmed: true, idempotency_key: 'bad key' }).success, false)
        const web = webToolDefinitions.find((tool) => tool.name === 'place_order')
        assert.ok(web.properties.idempotency_key)
        assert.ok(!web.required.includes('idempotency_key'))
    })

    describe('comparison and review tools', () => {
        const mcpSchema = (name) => z.object(createMcpToolDefinitions(z).find((tool) => tool.name === name).inputSchema)
        const web = (name) => webToolDefinitions.find((tool) => tool.name === name)

        it('compare_products takes 2 to 4 product ids', () => {
            const schema = mcpSchema('compare_products')
            assert.equal(schema.safeParse({ product_ids: [1, 2] }).success, true)
            assert.equal(schema.safeParse({ product_ids: [1, 2, 3, 4] }).success, true)
            assert.equal(schema.safeParse({ product_ids: [1] }).success, false)
            assert.equal(schema.safeParse({ product_ids: [1, 2, 3, 4, 5] }).success, false)
            assert.equal(schema.safeParse({ product_ids: [1, 'x'] }).success, false)
            const ids = web('compare_products').properties.product_ids
            assert.deepEqual([ids.minItems, ids.maxItems], [2, 4])
        })

        it('get_reviews takes paging and a sort, and is read-only', () => {
            const schema = mcpSchema('get_reviews')
            assert.equal(schema.safeParse({ product_id: 1 }).success, true)
            assert.equal(schema.safeParse({ product_id: 1, limit: 20, offset: 0, sort: 'highest' }).success, true)
            assert.equal(schema.safeParse({ product_id: 1, limit: 21 }).success, false)
            assert.equal(schema.safeParse({ product_id: 1, sort: 'funniest' }).success, false)
            assert.equal(web('get_reviews').readOnly, true)
        })

        it('add_review needs a rating from 1 to 5, text and a first-name author, and warns about personal details', () => {
            const schema = mcpSchema('add_review')
            const good = { product_id: 1, rating: 5, text: 'Works well and arrived quickly.', author: 'Asha' }
            assert.equal(schema.safeParse(good).success, true)
            assert.equal(schema.safeParse({ ...good, rating: 6 }).success, false)
            assert.equal(schema.safeParse({ ...good, text: 'short' }).success, false)
            assert.equal(schema.safeParse({ ...good, author: '' }).success, false)
            assert.equal(schema.safeParse({ ...good, title: 'x'.repeat(81) }).success, false)
            const tool = createMcpToolDefinitions(z).find((item) => item.name === 'add_review')
            assert.match(tool.description, /personal details/)
            assert.match(tool.description, /never invent/)
            assert.deepEqual(web('add_review').required, ['product_id', 'rating', 'text', 'author'])
        })

        it('search_products can sort by rating', () => {
            assert.equal(mcpSchema('search_products').safeParse({ sort: 'rating' }).success, true)
            assert.ok(web('search_products').properties.sort.enum.includes('rating'))
        })
    })
})
