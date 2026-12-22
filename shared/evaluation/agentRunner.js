// Runs one task with a model that calls the shop's tools, and records what happened.
// The model call is passed in as `createMessage`, so tests use a scripted fake and cost
// nothing, while the CLI passes the real Anthropic client.
//
// The runner never reads the model's answer for correctness: grading is done afterwards
// by the task, from the final shop state and the list of tool calls.

const DEFAULT_MAX_TURNS = 12
const DEFAULT_MAX_TOKENS = 16000

// US dollars per million tokens, from the Claude API price table checked on 2026-12-10.
// Check current prices before relying on these. Cache discounts are not modelled.
export const MODEL_PRICES = {
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
    'claude-sonnet-5-6': { input: 2, output: 10 },
    'claude-opus-5-6': { input: 4, output: 20 },
}

export function estimateCostUsd(model, { inputTokens = 0, outputTokens = 0 }) {
    const price = MODEL_PRICES[model]
    if (!price) {
        throw new Error(`No price known for model "${model}". Add it to MODEL_PRICES so the spending cap can be enforced.`)
    }
    return (inputTokens * price.input + outputTokens * price.output) / 1_000_000
}

function textOf(content) {
    return content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
        .trim()
}

// Runs every tool call of one model turn and returns the results as one user message,
// which keeps parallel tool calls together.
async function runToolCalls(content, callTool, calls) {
    const results = []
    for (const block of content.filter((item) => item.type === 'tool_use')) {
        const outcome = await callTool(block.name, block.input ?? {})
        calls.push({ name: block.name, args: block.input ?? {}, isError: outcome.isError })
        results.push({ type: 'tool_result', tool_use_id: block.id, content: outcome.text, ...(outcome.isError ? { is_error: true } : {}) })
    }
    return { role: 'user', content: results }
}

// `budget` is shared by all runs of one evaluation: { maxUsd, spentUsd }.
export async function runAgentTask({
    task,
    createMessage,
    callTool,
    model,
    system,
    tools,
    budget,
    maxTurns = DEFAULT_MAX_TURNS,
    maxTokens = DEFAULT_MAX_TOKENS,
}) {
    const startedAt = Date.now()
    const messages = [{ role: 'user', content: task.prompt }]
    const calls = []
    const usage = { inputTokens: 0, outputTokens: 0 }
    const outcome = { taskId: task.id, calls, usage, costUsd: 0, finalText: '', ended: 'max_turns', turns: 0, error: undefined }

    try {
        for (let turn = 1; turn <= maxTurns; turn++) {
            if (budget && budget.spentUsd >= budget.maxUsd) {
                outcome.ended = 'budget'
                break
            }
            const response = await createMessage({ model, max_tokens: maxTokens, system, tools, messages })
            outcome.turns = turn
            usage.inputTokens += response.usage?.input_tokens ?? 0
            usage.outputTokens += response.usage?.output_tokens ?? 0
            const turnCost = estimateCostUsd(model, {
                inputTokens: response.usage?.input_tokens,
                outputTokens: response.usage?.output_tokens,
            })
            outcome.costUsd += turnCost
            if (budget) {
                budget.spentUsd += turnCost
            }

            messages.push({ role: 'assistant', content: response.content })
            outcome.finalText = textOf(response.content)
            if (response.stop_reason !== 'tool_use') {
                outcome.ended = response.stop_reason
                break
            }
            messages.push(await runToolCalls(response.content, callTool, calls))
        }
    } catch (error) {
        outcome.ended = 'error'
        outcome.error = `${error?.status ? `HTTP ${error.status}: ` : ''}${error?.message ?? error}`
    }
    outcome.milliseconds = Date.now() - startedAt
    return outcome
}
