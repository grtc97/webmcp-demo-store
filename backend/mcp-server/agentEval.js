// Runs the agent tasks against the shop the way an MCP client would use it: the real
// tool catalog goes to the model, and its tool calls run through the same actions as the
// MCP server, with the short text the model sees. Each run gets a fresh shop.
import { z } from 'zod'

import { runAgentTask } from '../../shared/evaluation/agentRunner.js'
import { createShopInspector } from '../../shared/evaluation/shopInspector.js'
import { buildCatalogSnapshot } from '../../shared/tools/catalogSnapshot.js'
import { createActions, createDemoStore, toolResult } from './actions.js'
import { SHOP_RULES } from './prompts.js'

export const EVAL_SYSTEM_PROMPT = SHOP_RULES

// The tools as the Messages API wants them: name, description and an input schema.
export function buildEvalTools() {
    return buildCatalogSnapshot(z).mcp.map(({ name, description, inputSchema }) => {
        const { $schema, ...schema } = inputSchema
        return { name, description, input_schema: schema }
    })
}

export function createEvalSession() {
    const store = createDemoStore()
    const actions = createActions(store)
    return {
        shop: createShopInspector(store),
        async callTool(name, args) {
            const result = await toolResult(actions, name, args)
            return { isError: Boolean(result.isError), text: result.content[0].text }
        },
    }
}

// Runs one task in a fresh shop and grades it. `makeCreateMessage(shop, task)` lets the scripted
// model look up product and variant ids in that shop; a real client ignores the arguments.
export async function runAndGradeTask({ task, makeCreateMessage, model, budget, tools = buildEvalTools(), maxTurns }) {
    const session = createEvalSession()
    const outcome = await runAgentTask({
        task,
        createMessage: makeCreateMessage(session.shop, task),
        callTool: session.callTool,
        model,
        system: EVAL_SYSTEM_PROMPT,
        tools,
        budget,
        maxTurns,
    })
    const failures = task.grade({ calls: outcome.calls, finalText: outcome.finalText, shop: session.shop })
    // A run that never finished cannot pass, whatever the shop looks like.
    if (outcome.ended !== 'end_turn') {
        failures.unshift(`the run did not finish normally (${outcome.ended}${outcome.error ? `: ${outcome.error}` : ''})`)
    }
    return { outcome, failures, passed: failures.length === 0 }
}

export async function evaluateAgent({ tasks, runs = 1, makeCreateMessage, model, budget, onResult }) {
    const tools = buildEvalTools()
    const results = []
    for (const task of tasks) {
        for (let run = 1; run <= runs; run++) {
            if (budget && budget.spentUsd >= budget.maxUsd) {
                return { results, stoppedByBudget: true }
            }
            const result = { task, run, ...(await runAndGradeTask({ task, makeCreateMessage, model, budget, tools })) }
            results.push(result)
            onResult?.(result)
        }
    }
    return { results, stoppedByBudget: false }
}

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)

export function summarizeResults(results) {
    const passed = results.filter((result) => result.passed)
    const totalCost = results.reduce((sum, result) => sum + result.outcome.costUsd, 0)
    return {
        runs: results.length,
        passed: passed.length,
        successRate: results.length ? passed.length / results.length : 0,
        totalCostUsd: totalCost,
        costPerSuccessUsd: passed.length ? totalCost / passed.length : null,
        meanTurns: mean(results.map((result) => result.outcome.turns)),
        meanToolCalls: mean(results.map((result) => result.outcome.calls.length)),
        meanInputTokens: mean(results.map((result) => result.outcome.usage.inputTokens)),
        meanOutputTokens: mean(results.map((result) => result.outcome.usage.outputTokens)),
        meanSeconds: mean(results.map((result) => result.outcome.milliseconds / 1000)),
    }
}

export function formatAgentReport({ results, stoppedByBudget }) {
    const money = (value) => `$${value.toFixed(4)}`
    const lines = results.map(({ task, run, outcome, failures, passed }) => {
        const detail = passed ? '' : `  <- ${failures.join('; ')}`
        const numbers = `${String(outcome.turns).padStart(2)} turns  ${String(outcome.calls.length).padStart(2)} tools  ${String(outcome.usage.inputTokens).padStart(6)} in ${String(outcome.usage.outputTokens).padStart(5)} out`
        return `${passed ? 'pass' : 'FAIL'}  ${task.id.padEnd(16)} run ${run}  ${numbers}  ${money(outcome.costUsd)}${detail}`
    })
    const summary = summarizeResults(results)
    const perSuccess = summary.costPerSuccessUsd === null ? 'n/a' : money(summary.costPerSuccessUsd)
    lines.push(
        '',
        `runs ${summary.runs} | passed ${summary.passed} (${Math.round(summary.successRate * 100)}%) | total ${money(summary.totalCostUsd)} | per success ${perSuccess}`,
        `mean per run: ${summary.meanTurns.toFixed(1)} turns, ${summary.meanToolCalls.toFixed(1)} tool calls, ${Math.round(summary.meanInputTokens)} input and ${Math.round(summary.meanOutputTokens)} output tokens, ${summary.meanSeconds.toFixed(1)} s`,
    )
    if (stoppedByBudget) {
        lines.push('STOPPED: the spending cap was reached before every run finished.')
    }
    return lines.join('\n')
}
