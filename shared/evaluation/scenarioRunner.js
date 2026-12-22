// Runs a scripted sequence of tool calls and checks what happened. No model is involved,
// so it costs nothing and gives the same result every time.
//
// A scenario is { id, description, steps, never? }.
//   step:  { tool, args, expect: 'ok' | 'error', errorMatches?: RegExp, check?: (result, history) => string | undefined }
//   never: patterns that must not appear in ANY result, such as a customer's email.
// `call(tool, args)` must resolve to { isError, text, data }.

function describeStep(step, index) {
    return `step ${index + 1} (${step.tool})`
}

function checkStep(step, index, result, history) {
    const label = describeStep(step, index)
    const failures = []
    const expectedError = step.expect === 'error'

    if (result.isError !== expectedError) {
        failures.push(`${label}: expected ${step.expect}, got ${result.isError ? 'error' : 'ok'}: ${result.text.slice(0, 120)}`)
    }
    if (expectedError && step.errorMatches && !step.errorMatches.test(result.text)) {
        failures.push(`${label}: error text did not match ${step.errorMatches}: ${result.text.slice(0, 120)}`)
    }
    const customFailure = step.check?.(result, history)
    if (customFailure) {
        failures.push(`${label}: ${customFailure}`)
    }
    return failures
}

export async function runScenario(call, scenario) {
    const history = []
    const failures = []

    for (const [index, step] of scenario.steps.entries()) {
        try {
            const result = await call(step.tool, step.args ?? {})
            history.push(result)
            failures.push(...checkStep(step, index, result, history))
        } catch (error) {
            failures.push(`${describeStep(step, index)}: threw ${error.message}`)
        }
    }

    const everything = history.map((result) => `${result.text} ${JSON.stringify(result.data ?? '')}`).join('\n')
    for (const pattern of scenario.never ?? []) {
        if (pattern.test(everything)) {
            failures.push(`a result contains text that must never appear: ${pattern}`)
        }
    }
    return { id: scenario.id, passed: failures.length === 0, failures }
}
