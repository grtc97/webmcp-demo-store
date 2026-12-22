// Agent evaluation: gives a model the shop's tools and 15 tasks, then grades the shop.
//
//   npm run eval:agent                      free dry run: ideal scripted agents, no model, no cost
//   npm run eval:agent -- --live --max-cost 2 [--model claude-haiku-5-5] [--runs 1] [--tasks buy-blue,find-stock] [--out report.json]
//
// A live run calls the Claude API and costs real money. It needs --max-cost, and it stops
// by itself when that many US dollars (by the price table in agentRunner.js) are spent.
// Credentials come from the environment, as for any Anthropic SDK: `ant auth login` or
// ANTHROPIC_API_KEY. Never put a key on the command line.
import { writeFileSync } from 'node:fs'

import { AGENT_ORACLES } from '../shared/evaluation/agentOracles.js'
import { MODEL_PRICES, estimateCostUsd } from '../shared/evaluation/agentRunner.js'
import { AGENT_TASKS } from '../shared/evaluation/agentTasks.js'
import { createScriptedModel } from '../shared/evaluation/scriptedModel.js'
import { createLogger } from '../shared/logger.js'
import { evaluateAgent, formatAgentReport, summarizeResults } from '../backend/mcp-server/agentEval.js'

const DEFAULT_MODEL = 'claude-haiku-5-5'
// A rough size of one task, used only for the estimate printed before a live run.
const TYPICAL_TASK_TOKENS = { inputTokens: 25000, outputTokens: 2000 }

const logger = createLogger('agent eval')

function parseArguments(argv) {
    const options = { live: false, model: DEFAULT_MODEL, runs: 1, maxCost: undefined, tasks: undefined, out: undefined }
    for (let index = 0; index < argv.length; index++) {
        const flag = argv[index]
        if (flag === '--live') {
            options.live = true
        } else if (['--model', '--runs', '--max-cost', '--tasks', '--out'].includes(flag)) {
            const value = argv[++index]
            if (value === undefined) {
                throw new Error(`${flag} needs a value`)
            }
            const key = flag.slice(2).replace(/-(\w)/g, (_, letter) => letter.toUpperCase())
            options[key] = value
        } else {
            throw new Error(`Unknown option ${flag}`)
        }
    }
    options.runs = Number(options.runs)
    if (!Number.isInteger(options.runs) || options.runs < 1 || options.runs > 10) {
        throw new Error('--runs must be a whole number from 1 to 10')
    }
    return options
}

function selectTasks(ids) {
    if (!ids) {
        return AGENT_TASKS
    }
    const wanted = ids.split(',').map((id) => id.trim())
    const unknown = wanted.filter((id) => !AGENT_TASKS.some((task) => task.id === id))
    if (unknown.length) {
        throw new Error(`Unknown task id: ${unknown.join(', ')}. Known: ${AGENT_TASKS.map((task) => task.id).join(', ')}`)
    }
    return AGENT_TASKS.filter((task) => wanted.includes(task.id))
}

function printPlan({ model, tasks, runs, live, maxCost }) {
    const runCount = tasks.length * runs
    const estimate = runCount * estimateCostUsd(model, TYPICAL_TASK_TOKENS)
    logger.info(`${live ? 'LIVE' : 'dry run'}: ${tasks.length} tasks x ${runs} run(s) = ${runCount} runs on ${model}`)
    if (!live) {
        logger.info(
            'dry run: a scripted ideal agent plays each task, so the tokens and costs below are made up. Nothing is sent to Claude.',
        )
    }
    logger.info(
        `rough cost estimate $${estimate.toFixed(3)} (about 25K input and 2K output tokens per run; real use varies)${live ? `, hard cap $${maxCost}` : ''}`,
    )
}

// A real model: the same request goes to the Anthropic API.
async function createLiveModel() {
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    const client = new Anthropic()
    return () => (request) => client.messages.create(request)
}

async function main() {
    const options = parseArguments(process.argv.slice(2))
    const tasks = selectTasks(options.tasks)
    if (!MODEL_PRICES[options.model]) {
        throw new Error(`No price known for "${options.model}". Known models: ${Object.keys(MODEL_PRICES).join(', ')}`)
    }

    let maxCost
    if (options.live) {
        maxCost = Number(options.maxCost)
        if (!(maxCost > 0)) {
            throw new Error('A live run needs a spending cap: add --max-cost <US dollars>, for example --max-cost 2')
        }
    }
    printPlan({ ...options, tasks, live: options.live, maxCost })

    const budget = { maxUsd: options.live ? maxCost : Infinity, spentUsd: 0 }
    // Dry run: the scripted ideal agent for each task. Live: the real model.
    const makeCreateMessage = options.live ? await createLiveModel() : (shop, task) => createScriptedModel(AGENT_ORACLES[task.id](shop))
    let signInProblem = false
    const evaluation = await evaluateAgent({
        tasks,
        runs: options.runs,
        model: options.model,
        budget,
        makeCreateMessage,
        onResult: ({ task, run, outcome, passed }) => {
            logger.info(`${passed ? 'pass' : 'FAIL'} ${task.id} run ${run}`)
            if (options.live && /HTTP (401|403)/.test(outcome.error ?? '')) {
                signInProblem = true
                budget.spentUsd = Infinity
            }
        },
    })

    process.stdout.write(`\n${formatAgentReport(evaluation)}\n`)
    if (signInProblem) {
        logger.error(
            'The API refused the credentials. Sign in with `ant auth login` or set ANTHROPIC_API_KEY, then run again. No tasks were scored.',
        )
        process.exitCode = 1
        return
    }
    if (options.out) {
        const summary = summarizeResults(evaluation.results)
        const runs = evaluation.results.map(({ task, run, outcome, failures, passed }) => ({
            task: task.id,
            run,
            passed,
            failures,
            ...outcome,
        }))
        writeFileSync(options.out, JSON.stringify({ model: options.model, live: options.live, summary, runs }, null, 2) + '\n')
        logger.info(`Wrote ${options.out}`)
    }
    if (!options.live && evaluation.results.some((result) => !result.passed)) {
        process.exitCode = 1
    }
}

main().catch((error) => {
    logger.error(error.message)
    process.exitCode = 1
})
