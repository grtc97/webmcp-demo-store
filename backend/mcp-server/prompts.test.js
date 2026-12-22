import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { z } from 'zod'

import { createMcpToolDefinitions } from '../../shared/tools/definitions.js'
import { AEO_WALKTHROUGH, MAX_ITEM_LENGTH, PROMPTS, SHOP_RULES, buildFindAndBuyPrompt } from './prompts.js'

const TOOL_NAMES = new Set(createMcpToolDefinitions(z).map((tool) => tool.name))
const TOOL_LIKE_WORD = /\b(?:get|search|add|remove|set|place|check|show|compare)_[a-z_]+\b/g

describe('MCP prompts', () => {
    it('only name tools that exist', () => {
        for (const text of [SHOP_RULES, buildFindAndBuyPrompt('headphones'), AEO_WALKTHROUGH]) {
            const named = text.match(TOOL_LIKE_WORD) ?? []
            assert.ok(named.length > 0)
            for (const name of named) {
                assert.ok(TOOL_NAMES.has(name), `a prompt names a tool that does not exist: ${name}`)
            }
        }
    })

    it('carry the safety rules: no invented details, confirmation first, retry-safe orders', () => {
        assert.match(SHOP_RULES, /never invent/i)
        assert.match(SHOP_RULES, /confirm/i)
        assert.match(SHOP_RULES, /confirmed set to true/)
        assert.match(SHOP_RULES, /idempotency_key/)
        assert.match(buildFindAndBuyPrompt('x'), new RegExp(SHOP_RULES.slice(0, 40)))
    })

    it('put the item into the buying prompt, trimmed and limited in length', () => {
        assert.match(buildFindAndBuyPrompt('  wireless headphones  '), /to buy: wireless headphones\n/)
        const long = buildFindAndBuyPrompt('x'.repeat(500))
        assert.ok(long.includes('x'.repeat(MAX_ITEM_LENGTH)) && !long.includes('x'.repeat(MAX_ITEM_LENGTH + 1)))
    })

    it('have unique names, titles and descriptions', () => {
        assert.equal(new Set(PROMPTS.map((prompt) => prompt.name)).size, PROMPTS.length)
        assert.ok(PROMPTS.every((prompt) => prompt.title && prompt.description))
    })

    it('describe the AEO demo with the real product ids and names', () => {
        assert.match(AEO_WALKTHROUGH, /product 29/)
        assert.match(AEO_WALKTHROUGH, /product 28/)
        assert.match(AEO_WALKTHROUGH, /4,799/)
    })
})
