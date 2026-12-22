import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

import { createHttpServer } from './httpServer.js'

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

function createRecordingLogger() {
    const lines = []
    const record = (...parts) => lines.push(parts.join(' '))
    return { lines, info: record, warn: record, error: record }
}

async function withServer(options, work) {
    const logger = createRecordingLogger()
    const app = createHttpServer({ storeHtml: '<html></html>', logger, ...options })
    await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${app.httpServer.address().port}`
    try {
        await work({ url, logger, app })
    } finally {
        await app.close()
    }
}

async function connect(url, headers = {}) {
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers } }))
    return client
}

describe('request logs', () => {
    it('log each request and each tool call with a shared id, and never the arguments', async () => {
        await withServer({}, async ({ url, logger }) => {
            const client = await connect(url)
            await client.callTool({ name: 'add_to_cart', arguments: { variant_id: 4, quantity: 1 } })
            await client.callTool({ name: 'place_order', arguments: { customer: CUSTOMER, confirmed: true } })
            await client.callTool({ name: 'get_product', arguments: { product_id: 9999 } })
            await client.close()

            const requestLine = logger.lines.find((line) => /^req \w{8} POST \/mcp tools\/call:add_to_cart 200 \d+ms$/.test(line))
            assert.ok(requestLine, logger.lines.join('\n'))
            const requestId = requestLine.split(' ')[1]
            assert.ok(logger.lines.some((line) => new RegExp(`^req ${requestId} tool add_to_cart ok \\d+ms \\d+B$`).test(line)))
            assert.ok(logger.lines.some((line) => /tool get_product error/.test(line)))
            assert.ok(logger.lines.some((line) => /Session (opened|closed)/.test(line)))

            const everything = logger.lines.join('\n')
            for (const secret of ['asha@example.com', '9999999999', '1 Test Street', '411001', 'Asha Rao', 'customer']) {
                assert.ok(!everything.includes(secret), `a log line contains ${secret}`)
            }
        })
    })

    it('send the request id back in a header, and do not log health checks', async () => {
        await withServer({}, async ({ url, logger }) => {
            const response = await fetch(`${url}/health`)
            assert.match(response.headers.get('x-request-id'), /^[0-9a-f]{8}$/)
            assert.equal(logger.lines.filter((line) => line.includes('/health')).length, 0)
        })
    })
})

describe('rate limit', () => {
    it('refuses requests over the limit with a Retry-After header, and leaves /health alone', async () => {
        await withServer({ rateLimitPerMinute: 3 }, async ({ url }) => {
            const send = () => fetch(`${url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: JSON.stringify(INITIALIZE) })
            const statuses = []
            for (let call = 0; call < 5; call++) {
                statuses.push((await send()).status)
            }
            assert.deepEqual(statuses, [200, 200, 200, 429, 429])
            const limited = await send()
            assert.ok(Number(limited.headers.get('retry-after')) >= 1)
            assert.equal((await fetch(`${url}/health`)).status, 200)
        })
    })
})

describe('access token', () => {
    it('is not required unless one is set', async () => {
        await withServer({}, async ({ url }) => {
            const response = await fetch(`${url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: JSON.stringify(INITIALIZE) })
            assert.equal(response.status, 200)
        })
    })

    it('is required on /mcp when set: missing and wrong tokens get 401, the right one works', async () => {
        await withServer({ accessToken: 'demo-token-123' }, async ({ url, app }) => {
            const post = (headers) =>
                fetch(`${url}/mcp`, { method: 'POST', headers: { ...MCP_HEADERS, ...headers }, body: JSON.stringify(INITIALIZE) })
            const missing = await post({})
            assert.equal(missing.status, 401)
            assert.equal(missing.headers.get('www-authenticate'), 'Bearer')
            assert.equal((await post({ Authorization: 'Bearer wrong-token' })).status, 401)
            assert.equal((await post({ Authorization: 'demo-token-123' })).status, 401)
            assert.equal(app.registry.size(), 0)

            const client = await connect(url, { Authorization: 'Bearer demo-token-123' })
            assert.equal((await client.listTools()).tools.length, 16)
            await client.close()
            assert.equal((await fetch(`${url}/health`)).status, 200)
        })
    })

    it('never appears in the logs', async () => {
        await withServer({ accessToken: 'demo-token-123' }, async ({ url, logger }) => {
            await fetch(`${url}/mcp`, {
                method: 'POST',
                headers: { ...MCP_HEADERS, Authorization: 'Bearer demo-token-123' },
                body: JSON.stringify(INITIALIZE),
            })
            await fetch(`${url}/mcp`, {
                method: 'POST',
                headers: { ...MCP_HEADERS, Authorization: 'Bearer other-token' },
                body: JSON.stringify(INITIALIZE),
            })
            assert.ok(!logger.lines.join('\n').includes('demo-token-123'))
            assert.ok(!logger.lines.join('\n').includes('other-token'))
        })
    })
})
