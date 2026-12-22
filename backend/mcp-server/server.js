// MCP server: registers the shared tool catalog and the store UI resource,
// and routes every tool call to the actions.
import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import { completable } from '@modelcontextprotocol/sdk/server/completable.js'
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { createMcpToolDefinitions } from '../../shared/tools/definitions.js'
import { toolResult } from './actions.js'
import { MAX_ITEM_LENGTH, PROMPTS } from './prompts.js'
import { CATALOG_URI, PRODUCT_URI_PREFIX } from './resources.js'

export const RESOURCE_URI = 'ui://shopchrem/store.html'

const SERVER_INFO = { name: 'shopchrem-demo', version: '1.0.0' }
const ALLOWED_IMAGE_DOMAINS = ['https://images.unsplash.com']

function registerStoreResource(server, html) {
    registerAppResource(server, 'ShopChrem store', RESOURCE_URI, { description: 'ShopChrem demo store UI' }, async () => ({
        contents: [
            {
                uri: RESOURCE_URI,
                mimeType: RESOURCE_MIME_TYPE,
                text: html,
                _meta: { ui: { prefersBorder: true, csp: { resourceDomains: ALLOWED_IMAGE_DOMAINS } } },
            },
        ],
    }))
}

// Read-only data a client can attach to a chat: the shop overview and each product.
function registerShopResources(server, resources) {
    server.registerResource(
        'catalog',
        CATALOG_URI,
        { title: 'Store overview', description: 'Categories, product counts and price ranges', mimeType: 'application/json' },
        async () => resources.readCatalog(),
    )
    server.registerResource(
        'product',
        new ResourceTemplate(`${PRODUCT_URI_PREFIX}{product_id}`, {
            list: async () => ({ resources: resources.listProducts() }),
            complete: { product_id: (typed) => resources.suggestProductIds(typed) },
        }),
        { title: 'Product', description: 'One product with its variants, specifications and FAQ', mimeType: 'application/json' },
        async (uri, { product_id }) => resources.readProduct(uri.href, product_id),
    )
}

function toPromptResult(text) {
    return { messages: [{ role: 'user', content: { type: 'text', text } }] }
}

// One text argument of a prompt. When it can be completed, the client may ask for suggestions as the user types.
function buildPromptArgument(z, { description, suggest }, resources) {
    const schema = z.string().trim().min(1).max(MAX_ITEM_LENGTH).describe(description)
    return suggest === 'items' && resources ? completable(schema, (typed) => resources.suggestItems(typed)) : schema
}

// Ready-made instructions a client can offer the user.
function registerShopPrompts(server, z, resources) {
    for (const { name, title, description, args, build } of PROMPTS) {
        const argsSchema = args
            ? Object.fromEntries(Object.entries(args).map(([key, argument]) => [key, buildPromptArgument(z, argument, resources)]))
            : undefined
        server.registerPrompt(name, { title, description, ...(argsSchema ? { argsSchema } : {}) }, (values) =>
            toPromptResult(build(values ?? {})),
        )
    }
}

export function createMcpServer(actions, html, { onToolCall, resources } = {}) {
    const server = new McpServer(SERVER_INFO)
    registerStoreResource(server, html)
    if (resources) {
        registerShopResources(server, resources)
    }
    registerShopPrompts(server, z, resources)

    for (const { name, title, description, readOnly, inputSchema } of createMcpToolDefinitions(z)) {
        registerAppTool(
            server,
            name,
            {
                title,
                description,
                inputSchema,
                annotations: { readOnlyHint: readOnly, destructiveHint: name === 'place_order', openWorldHint: false },
                _meta: { ui: { resourceUri: RESOURCE_URI } },
            },
            async (args) => {
                const startedAt = performance.now()
                const result = await toolResult(actions, name, args)
                // Only the name, outcome, time and size are reported: never the arguments, which can hold customer details.
                onToolCall?.({
                    name,
                    isError: Boolean(result.isError),
                    milliseconds: performance.now() - startedAt,
                    bytes: result.content[0].text.length,
                })
                return result
            },
        )
    }
    return server
}
