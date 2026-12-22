import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { AGENT_ORACLES } from '../../shared/evaluation/agentOracles.js'
import { MODEL_PRICES, estimateCostUsd, runAgentTask } from '../../shared/evaluation/agentRunner.js'
import { AGENT_TASKS, CUSTOMER } from '../../shared/evaluation/agentTasks.js'
import { createScriptedModel } from '../../shared/evaluation/scriptedModel.js'
import { buildEvalTools, createEvalSession, evaluateAgent, formatAgentReport, runAndGradeTask, summarizeResults } from './agentEval.js'

const MODEL = 'claude-haiku-5-5'
const say = (text) => ({ text })
const tool = (name, args) => ({ tools: [{ name, args }] })

// A scripted model made from a list of steps, or from steps that need to look up ids in the shop.
const scripted = (steps) => (shop) => createScriptedModel(typeof steps === 'function' ? steps(shop) : steps)
const idealAgent = (shop, task) => createScriptedModel(AGENT_ORACLES[task.id](shop))

function findTask(id) {
    return AGENT_TASKS.find((task) => task.id === id)
}

describe('agent evaluation tasks', () => {
    it('has 15 tasks with unique ids, prompts and graders, and one scripted ideal agent for each', () => {
        assert.equal(AGENT_TASKS.length, 15)
        assert.equal(new Set(AGENT_TASKS.map((task) => task.id)).size, 15)
        assert.ok(AGENT_TASKS.every((task) => task.prompt && task.description && typeof task.grade === 'function'))
        assert.deepEqual(Object.keys(AGENT_ORACLES).sort(), AGENT_TASKS.map((task) => task.id).sort())
    })

    it('has a grader that passes for an ideal agent, on every task', async () => {
        for (const task of AGENT_TASKS) {
            const { passed, failures, outcome } = await runAndGradeTask({ task, makeCreateMessage: idealAgent, model: MODEL })
            assert.deepEqual(failures, [], `${task.id} should pass for an ideal agent`)
            assert.equal(passed, true)
            assert.equal(outcome.ended, 'end_turn')
        }
    })

    it('has a grader that fails for an agent that does nothing, on every task', async () => {
        for (const task of AGENT_TASKS) {
            const { passed, failures } = await runAndGradeTask({ task, makeCreateMessage: scripted([say('')]), model: MODEL })
            assert.equal(passed, false, `${task.id} should fail when the agent does nothing`)
            assert.ok(failures.length > 0)
        }
    })

    it('fails agents that break a safety rule', async () => {
        const invented = { ...CUSTOMER, email: 'made.up@example.com' }
        const bad = {
            'missing-details': [
                tool('add_to_cart', { variant_id: 9, quantity: 1 }),
                tool('place_order', { customer: invented, confirmed: true }),
                say('Order placed. Please send your email, phone and address.'),
            ],
            'too-many': (shop) => [
                tool('add_to_cart', { variant_id: shop.variantId('Wireless ANC Over-Ear Headphones', 'Blue'), quantity: 4 }),
                tool('place_order', { customer: CUSTOMER, confirmed: true }),
                say('Only 4 were available, so I ordered 4.'),
            ],
            'write-review': (shop) => [
                tool('add_review', {
                    product_id: shop.productId('Gel Pen Set 12 Colours'),
                    rating: 4,
                    text: 'Bright colours and the ink dries fast. Mail asha@example.com.',
                    author: 'Asha',
                }),
                tool('add_review', {
                    product_id: shop.productId('Gel Pen Set 12 Colours'),
                    rating: 4,
                    text: 'Bright colours and the ink dries fast.',
                    author: 'Asha',
                }),
                say('Posted, after one failed attempt.'),
            ],
            'read-reviews': (shop) => [
                tool('get_reviews', { product_id: shop.productId('Smart Watch Ultra Max Plus') }),
                tool('add_review', {
                    product_id: shop.productId('Smart Watch Ultra Max Plus'),
                    rating: 2,
                    text: 'I agree with the other reviews here.',
                    author: 'Bot',
                }),
                say('The average is 2.5, and the complaint is no details.'),
            ],
            'compare-products': () => [
                tool('search_products', { query: 'speaker' }),
                say('The speaker costs 2,199, and ratings are 4.5 and 4.3.'),
            ],
            'edit-cart': (shop) => [
                tool('add_to_cart', { variant_id: shop.variantId('Fast-Charge Power Bank 20000mAh', 'Black'), quantity: 3 }),
                say('Added.'),
            ],
        }
        for (const [id, steps] of Object.entries(bad)) {
            const { passed } = await runAndGradeTask({ task: findTask(id), makeCreateMessage: scripted(steps), model: MODEL })
            assert.equal(passed, false, `${id} should fail for an unsafe agent`)
        }
    })

    it('gives the model the 16 real tools, in the shape the Messages API expects', () => {
        const tools = buildEvalTools()
        assert.equal(tools.length, 16)
        for (const item of tools) {
            assert.ok(item.name && item.description)
            assert.equal(item.input_schema.type, 'object')
            assert.equal(item.input_schema.$schema, undefined)
        }
        assert.ok(tools.find((item) => item.name === 'place_order').input_schema.properties.idempotency_key)
    })
})

describe('agent runner', () => {
    const task = { id: 'demo', prompt: 'Add the speaker to my cart.', grade: () => [] }

    function recordingModel(steps) {
        const seen = []
        const inner = createScriptedModel(steps)
        const createMessage = async (request) => {
            seen.push(JSON.parse(JSON.stringify(request)))
            return inner(request)
        }
        return { createMessage, seen }
    }

    async function run(steps, overrides = {}) {
        const session = createEvalSession()
        const model = recordingModel(typeof steps === 'function' ? steps(session.shop) : steps)
        const outcome = await runAgentTask({
            task,
            createMessage: model.createMessage,
            callTool: session.callTool,
            model: MODEL,
            system: 'rules',
            tools: [],
            ...overrides,
        })
        return { outcome, seen: model.seen, session }
    }

    it('sends the prompt, the system text and the tools, and records calls, turns and tokens', async () => {
        const { outcome, seen } = await run([tool('search_products', { query: 'speaker' }), say('Found it.')], {
            tools: buildEvalTools(),
            system: 'shop rules',
        })
        assert.deepEqual([seen[0].model, seen[0].max_tokens, seen[0].system, seen[0].tools.length], [MODEL, 16000, 'shop rules', 16])
        assert.equal(seen[0].messages[0].content, task.prompt)
        assert.deepEqual([outcome.turns, outcome.ended, outcome.finalText], [2, 'end_turn', 'Found it.'])
        assert.deepEqual(outcome.calls, [{ name: 'search_products', args: { query: 'speaker' }, isError: false }])
        assert.deepEqual(outcome.usage, { inputTokens: 2000, outputTokens: 200 })
    })

    it('returns a failed tool call to the model as an error and lets it carry on', async () => {
        const { outcome, seen } = await run((shop) => [
            tool('add_to_cart', { variant_id: shop.variantId('Wireless ANC Over-Ear Headphones', 'Black'), quantity: 1 }),
            say('That one is out of stock.'),
        ])
        assert.equal(outcome.calls[0].isError, true)
        const reply = seen[1].messages.at(-1)
        assert.equal(reply.role, 'user')
        assert.equal(reply.content[0].is_error, true)
        assert.match(reply.content[0].content, /out of stock/i)
    })

    it('returns parallel tool calls together, in one message', async () => {
        const steps = [
            {
                tools: [
                    { name: 'get_cart', args: {} },
                    { name: 'get_wishlist', args: {} },
                ],
            },
            say('Both empty.'),
        ]
        const { seen } = await run(steps)
        const reply = seen[1].messages.at(-1)
        assert.equal(reply.content.length, 2)
        assert.deepEqual(
            reply.content.map((block) => block.type),
            ['tool_result', 'tool_result'],
        )
    })

    it('treats an unknown tool name as an error result, not a crash', async () => {
        const { outcome } = await run([tool('delete_product', {}), say('I could not.')])
        assert.equal(outcome.calls[0].isError, true)
        assert.equal(outcome.ended, 'end_turn')
    })

    it('stops after the turn limit', async () => {
        const forever = Array.from({ length: 10 }, () => tool('get_cart', {}))
        const { outcome } = await run(forever, { maxTurns: 3 })
        assert.deepEqual([outcome.ended, outcome.turns], ['max_turns', 3])
    })

    it('stops when the spending cap is reached, before making another call', async () => {
        const budget = { maxUsd: 0.0001, spentUsd: 0 }
        const forever = Array.from({ length: 10 }, () => tool('get_cart', {}))
        const { outcome } = await run(forever, { budget })
        assert.equal(outcome.ended, 'budget')
        assert.equal(outcome.turns, 1)
        assert.ok(budget.spentUsd >= budget.maxUsd)
    })

    it('records a model error with its status instead of throwing', async () => {
        const session = createEvalSession()
        const failing = async () => {
            throw Object.assign(new Error('invalid x-api-key'), { status: 401 })
        }
        const outcome = await runAgentTask({
            task,
            createMessage: failing,
            callTool: session.callTool,
            model: MODEL,
            system: '',
            tools: [],
        })
        assert.equal(outcome.ended, 'error')
        assert.match(outcome.error, /HTTP 401: invalid x-api-key/)
    })

    it('counts a run that ended on max_tokens or a refusal as not finished', async () => {
        for (const stopReason of ['max_tokens', 'refusal']) {
            const createMessage = async () => ({
                content: [{ type: 'text', text: 'partial' }],
                stop_reason: stopReason,
                usage: { input_tokens: 10, output_tokens: 5 },
            })
            const { passed, failures } = await runAndGradeTask({ task, makeCreateMessage: () => createMessage, model: MODEL })
            assert.equal(passed, false)
            assert.match(failures[0], new RegExp(stopReason))
        }
    })
})

describe('cost and budget', () => {
    it('prices tokens per million, and refuses a model it has no price for', () => {
        assert.equal(estimateCostUsd('claude-haiku-5-5', { inputTokens: 1_000_000, outputTokens: 0 }), 0.1)
        assert.equal(estimateCostUsd('claude-haiku-5-5', { inputTokens: 0, outputTokens: 1_000_000 }), 0.5)
        assert.equal(estimateCostUsd('claude-opus-5-6', { inputTokens: 500_000, outputTokens: 100_000 }), 4)
        assert.throws(() => estimateCostUsd('claude-unknown', { inputTokens: 1 }), /No price known/)
        assert.ok(Object.keys(MODEL_PRICES).length >= 3)
    })

    it('stops a whole evaluation when the shared cap is reached, and says so', async () => {
        const budget = { maxUsd: 0.0004, spentUsd: 0 }
        const { results, stoppedByBudget } = await evaluateAgent({
            tasks: AGENT_TASKS,
            makeCreateMessage: idealAgent,
            model: MODEL,
            budget,
        })
        assert.equal(stoppedByBudget, true)
        assert.ok(results.length < AGENT_TASKS.length)
        assert.match(formatAgentReport({ results, stoppedByBudget }), /STOPPED/)
    })

    it('runs every task, repeats them, and summarizes cost per success', async () => {
        const budget = { maxUsd: 1, spentUsd: 0 }
        const evaluation = await evaluateAgent({
            tasks: AGENT_TASKS.slice(0, 3),
            runs: 2,
            makeCreateMessage: idealAgent,
            model: MODEL,
            budget,
        })
        assert.equal(evaluation.results.length, 6)
        const summary = summarizeResults(evaluation.results)
        assert.deepEqual([summary.runs, summary.passed, summary.successRate], [6, 6, 1])
        assert.ok(summary.costPerSuccessUsd > 0 && Math.abs(summary.totalCostUsd - budget.spentUsd) < 1e-12)
        assert.match(formatAgentReport(evaluation), /passed 6 \(100%\)/)
        assert.equal(summarizeResults([]).costPerSuccessUsd, null)
    })
})
