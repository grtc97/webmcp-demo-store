import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { z } from 'zod'

import { buildCatalogSnapshot } from './catalogSnapshot.js'

const SNAPSHOT_URL = new URL('./toolCatalog.snapshot.json', import.meta.url)

// Names of the tools whose entry differs between two lists.
function findChangedTools(current, saved) {
    const savedByName = new Map(saved.map((tool) => [tool.name, JSON.stringify(tool)]))
    const names = new Set([...current.map((tool) => tool.name), ...saved.map((tool) => tool.name)])
    const currentByName = new Map(current.map((tool) => [tool.name, JSON.stringify(tool)]))
    return [...names].filter((name) => currentByName.get(name) !== savedByName.get(name))
}

describe('tool catalog snapshot', () => {
    const current = buildCatalogSnapshot(z)
    const saved = JSON.parse(readFileSync(SNAPSHOT_URL, 'utf-8'))

    it('matches the saved copy, so a tool only changes on purpose', () => {
        const changed = [
            ...findChangedTools(current.mcp, saved.mcp).map((name) => `mcp:${name}`),
            ...findChangedTools(current.web, saved.web).map((name) => `web:${name}`),
        ]
        assert.deepEqual(changed, [], 'Tool definitions changed. If that is intended, run: npm run update:tool-snapshot')
    })

    it('notices a changed description or schema', () => {
        const edited = structuredClone(saved.mcp)
        edited[0].description += ' (changed)'
        edited[1].inputSchema.properties.product_id.minimum = 5
        assert.deepEqual(findChangedTools(edited, saved.mcp), [edited[0].name, edited[1].name])
    })

    it('notices an added or removed tool', () => {
        assert.deepEqual(findChangedTools(saved.mcp.slice(1), saved.mcp), [saved.mcp[0].name])
    })
})

describe('tool catalog contract between WebMCP and MCP', () => {
    const { mcp, web } = buildCatalogSnapshot(z)

    it('offers the same tools, except show_checkout which only MCP has', () => {
        const webNames = web.map((tool) => tool.name).sort()
        const mcpNames = mcp
            .map((tool) => tool.name)
            .filter((name) => name !== 'show_checkout')
            .sort()
        assert.deepEqual(webNames, mcpNames)
    })

    it('uses the same input names and read-only flag in both, except place_order which has a different shape', () => {
        for (const webTool of web.filter((tool) => tool.name !== 'place_order')) {
            const mcpTool = mcp.find((tool) => tool.name === webTool.name)
            assert.deepEqual(
                Object.keys(webTool.properties).sort(),
                Object.keys(mcpTool.inputSchema.properties ?? {}).sort(),
                `${webTool.name}: input names differ`,
            )
            assert.equal(webTool.readOnly, mcpTool.readOnly, `${webTool.name}: read-only flag differs`)
        }
    })

    it('has the same customer fields for place_order in both', () => {
        const webFields = Object.keys(web.find((tool) => tool.name === 'place_order').properties).filter(
            (name) => name !== 'idempotency_key',
        )
        const mcpFields = Object.keys(mcp.find((tool) => tool.name === 'place_order').inputSchema.properties.customer.properties)
        assert.deepEqual(webFields.sort(), mcpFields.sort())
    })

    it('marks exactly the tools that change the shop as not read-only', () => {
        const writers = mcp
            .filter((tool) => !tool.readOnly)
            .map((tool) => tool.name)
            .sort()
        assert.deepEqual(writers, [
            'add_review',
            'add_to_cart',
            'add_to_wishlist',
            'place_order',
            'remove_from_cart',
            'remove_from_wishlist',
            'set_cart_quantity',
        ])
    })
})
