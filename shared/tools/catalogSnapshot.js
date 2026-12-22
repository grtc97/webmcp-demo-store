// A plain-data picture of the whole tool catalog: what a chat client or an agent sees.
// The snapshot test compares it with the saved copy, so a changed name, description or
// input schema shows up in review instead of surprising a client.
import { createMcpToolDefinitions, webToolDefinitions } from './definitions.js'

// `z` is passed in, as in definitions.js, so the website never bundles Zod.
export function buildCatalogSnapshot(z) {
    return {
        mcp: createMcpToolDefinitions(z).map(({ name, title, description, readOnly, inputSchema }) => ({
            name,
            title,
            description,
            readOnly,
            inputSchema: z.toJSONSchema(z.object(inputSchema), { io: 'input' }),
        })),
        web: webToolDefinitions.map(({ name, description, readOnly, properties, required }) => ({
            name,
            description,
            readOnly: Boolean(readOnly),
            properties,
            required: required ?? [],
        })),
    }
}
