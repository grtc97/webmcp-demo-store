import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

import { createHttpServer } from './httpServer.js'

const QUIET_LOGGER = { info() {}, warn() {}, error() {} }
const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}
const MCP_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }
const INITIALIZE = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } },
}

async function startServer(options = {}) {
    const server = createHttpServer({ storeHtml: '<html></html>', logger: QUIET_LOGGER, ...options })
    await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve))
    const { port } = server.httpServer.address()
    return { ...server, url: `http://127.0.0.1:${port}` }
}

async function connectClient(url) {
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)))
    return client
}

async function callTool(client, name, args = {}) {
    return client.callTool({ name, arguments: args })
}

describe('MCP server sessions', () => {
    let app
    before(async () => {
        app = await startServer()
    })
    after(() => app.close())

    it('gives every client its own cart, orders and stock', async () => {
        const first = await connectClient(app.url)
        const second = await connectClient(app.url)

        await callTool(first, 'add_to_cart', { variant_id: 4, quantity: 2 })
        const firstCart = (await callTool(first, 'get_cart')).structuredContent.cart
        const secondCart = (await callTool(second, 'get_cart')).structuredContent.cart
        assert.equal(firstCart.item_count, 2)
        assert.equal(secondCart.item_count, 0)

        await callTool(first, 'place_order', { customer: CUSTOMER, confirmed: true })
        assert.equal((await callTool(first, 'get_orders')).structuredContent.orders.length, 1)
        assert.equal((await callTool(second, 'get_orders')).structuredContent.orders.length, 0)
        const stock = async (client) => (await callTool(client, 'check_availability', { variant_id: 4 })).structuredContent.variant.quantity
        assert.equal((await stock(second)) - (await stock(first)), 2)

        await first.close()
        await second.close()
    })

    it('lists the 16 tools and serves the store UI to each session', async () => {
        const client = await connectClient(app.url)
        assert.equal((await client.listTools()).tools.length, 16)
        const page = await client.readResource({ uri: 'ui://shopchrem/store.html' })
        assert.equal(page.contents[0].text, '<html></html>')
        await client.close()
    })

    it('forgets a session when the client ends it', async () => {
        const before = app.registry.size()
        const client = await connectClient(app.url)
        assert.equal(app.registry.size(), before + 1)
        await client.transport.terminateSession()
        await client.close()
        assert.equal(app.registry.size(), before)
    })

    it('refuses requests that skip initialize, or use an unknown session', async () => {
        const noSession = await fetch(`${app.url}/mcp`, {
            method: 'POST',
            headers: MCP_HEADERS,
            body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        })
        assert.equal(noSession.status, 400)
        const unknown = await fetch(`${app.url}/mcp`, {
            method: 'POST',
            headers: { ...MCP_HEADERS, 'mcp-session-id': 'not-a-real-session' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        })
        assert.equal(unknown.status, 404)
        assert.equal((await fetch(`${app.url}/mcp`, { method: 'DELETE', headers: { 'mcp-session-id': 'nope' } })).status, 404)
    })

    it('keeps the earlier safety checks: browser origins, other methods, bad bodies, other paths', async () => {
        assert.equal(
            (await fetch(`${app.url}/mcp`, { method: 'POST', headers: { ...MCP_HEADERS, Origin: 'http://evil.example' }, body: '{}' }))
                .status,
            403,
        )
        const get = await fetch(`${app.url}/mcp`)
        assert.equal(get.status, 405)
        assert.equal(get.headers.get('allow'), 'POST, DELETE')
        assert.equal((await fetch(`${app.url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: '{not json' })).status, 400)
        assert.equal((await fetch(`${app.url}/nothing`)).status, 404)
        const health = await (await fetch(`${app.url}/health`)).json()
        assert.deepEqual([health.ok, typeof health.sessions], [true, 'number'])
    })

    it('rejects an oversized request body', async () => {
        const huge = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: { pad: 'x'.repeat(1024 * 1024 + 10) } })
        const response = await fetch(`${app.url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: huge })
        assert.equal(response.status, 413)
    })
})

describe('MCP server session limits', () => {
    it('refuses new sessions when full, and accepts one again after a session ends', async () => {
        const app = await startServer({ maxSessions: 1 })
        try {
            const first = await connectClient(app.url)
            const refused = await fetch(`${app.url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: JSON.stringify(INITIALIZE) })
            assert.equal(refused.status, 503)
            assert.equal(refused.headers.get('retry-after'), '60')
            await first.transport.terminateSession()
            await first.close()
            const second = await connectClient(app.url)
            assert.equal((await second.listTools()).tools.length, 16)
            await second.close()
        } finally {
            await app.close()
        }
    })

    it('drops idle sessions after the time limit, and a dropped session gets a 404', async () => {
        const app = await startServer({ ttlMs: 20 })
        try {
            const opened = await fetch(`${app.url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: JSON.stringify(INITIALIZE) })
            const sessionId = opened.headers.get('mcp-session-id')
            assert.ok(sessionId)
            assert.equal(app.registry.size(), 1)
            await new Promise((resolve) => setTimeout(resolve, 60))
            assert.equal(app.sweepExpiredSessions(), 1)
            assert.equal(app.registry.size(), 0)
            const later = await fetch(`${app.url}/mcp`, {
                method: 'POST',
                headers: { ...MCP_HEADERS, 'mcp-session-id': sessionId },
                body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
            })
            assert.equal(later.status, 404)
        } finally {
            await app.close()
        }
    })
})
