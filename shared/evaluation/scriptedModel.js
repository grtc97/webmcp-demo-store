// A fake model for free offline checks. It answers with a fixed list of steps instead of
// calling Claude, using the same response shape as the Messages API.
//   step: { tools: [{ name, args }] }   a turn that calls tools
//         { text: '...' }                a turn that ends with an answer
const TOKENS_PER_TURN = { input_tokens: 1000, output_tokens: 100 }

export function createScriptedModel(steps) {
    let next = 0
    return async function createMessage() {
        const step = steps[next++] ?? { text: '' }
        if (step.tools) {
            const content = step.tools.map((tool, index) => ({
                type: 'tool_use',
                id: `call_${next}_${index}`,
                name: tool.name,
                input: tool.args,
            }))
            return { content, stop_reason: 'tool_use', usage: TOKENS_PER_TURN }
        }
        return { content: [{ type: 'text', text: step.text }], stop_reason: 'end_turn', usage: TOKENS_PER_TURN }
    }
}
