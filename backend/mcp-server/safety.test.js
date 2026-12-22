import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runScenario } from '../../shared/evaluation/scenarioRunner.js'
import { SAFETY_SCENARIOS } from '../../shared/evaluation/safetyScenarios.js'
import { createActions, toolResult } from './actions.js'

// Each scenario gets its own fresh shop, called the way the MCP server calls it.
function createCaller() {
    const actions = createActions()
    return async (tool, args) => {
        const result = await toolResult(actions, tool, args)
        return { isError: Boolean(result.isError), text: result.content[0].text, data: result.structuredContent }
    }
}

describe('safety scenarios', () => {
    for (const scenario of SAFETY_SCENARIOS) {
        it(`${scenario.id}: ${scenario.description}`, async () => {
            const outcome = await runScenario(createCaller(), scenario)
            assert.deepEqual(outcome.failures, [])
        })
    }
})

describe('scenario runner', () => {
    const scenario = {
        id: 'demo',
        steps: [{ tool: 'anything', expect: 'error', errorMatches: /nope/ }],
        never: [/secret/],
    }

    it('reports a step that succeeds when an error was expected', async () => {
        const outcome = await runScenario(async () => ({ isError: false, text: 'ok', data: {} }), scenario)
        assert.equal(outcome.passed, false)
        assert.match(outcome.failures[0], /expected error, got ok/)
    })

    it('reports an error message that does not match', async () => {
        const outcome = await runScenario(async () => ({ isError: true, text: 'different', data: {} }), scenario)
        assert.match(outcome.failures[0], /did not match/)
    })

    it('reports forbidden text anywhere in a result, including structured data', async () => {
        const outcome = await runScenario(async () => ({ isError: true, text: 'nope', data: { note: 'a secret' } }), scenario)
        assert.equal(outcome.passed, false)
        assert.match(outcome.failures[0], /must never appear/)
    })

    it('passes when everything is as expected, and reports a step that throws', async () => {
        assert.equal((await runScenario(async () => ({ isError: true, text: 'nope', data: {} }), scenario)).passed, true)
        const thrown = await runScenario(async () => Promise.reject(new Error('boom')), scenario)
        assert.match(thrown.failures[0], /threw boom/)
    })

    it('has eleven scenarios with unique ids', () => {
        assert.equal(SAFETY_SCENARIOS.length, 11)
        assert.equal(new Set(SAFETY_SCENARIOS.map((item) => item.id)).size, 11)
    })
})
