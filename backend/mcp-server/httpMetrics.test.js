import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

import { createHttpServer } from './httpServer.js'

const QUIET_LOGGER = { info() {}, warn() {}, error() {} }
const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9876501234',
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

async function withServer(options, work) {
    const app = createHttpServer({ storeHtml: '<html></html>', logger: QUIET_LOGGER, ...options })
    await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${app.httpServer.address().port}`
    try {
        await work({ url, app })
    } finally {
        await app.close()
    }
}

async function connect(url, headers = {}) {
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers } }))
    return client
}

const seriesValue = (text, series) =>
    Number(
        text
            .split('\n')
            .find((line) => line.startsWith(`${series} `))
            ?.split(' ')
            .pop(),
    )

describe('/metrics', () => {
    it('shows tool calls, errors, sessions and request statuses after real traffic', async () => {
        await withServer({}, async ({ url }) => {
            const client = await connect(url)
            await client.callTool({ name: 'search_products', arguments: { query: 'earphones' } })
            await client.callTool({ name: 'search_products', arguments: {} })
            await client.callTool({ name: 'get_product', arguments: { product_id: 999 } })
            const response = await fetch(`${url}/metrics`)
            assert.equal(response.status, 200)
            assert.match(response.headers.get('content-type'), /^text\/plain; version=0\.0\.4/)
            const text = await response.text()

            assert.equal(seriesValue(text, 'shopchrem_tool_calls_total{tool="search_products",outcome="ok"}'), 2)
            assert.equal(seriesValue(text, 'shopchrem_tool_calls_total{tool="get_product",outcome="error"}'), 1)
            assert.equal(seriesValue(text, 'shopchrem_tool_calls_total{tool="get_cart",outcome="ok"}') || 0, 0)
            assert.ok(seriesValue(text, 'shopchrem_tool_result_bytes_total{tool="search_products"}') > 1000)
            assert.equal(seriesValue(text, 'shopchrem_tool_duration_seconds_count{tool="search_products"}'), 2)
            assert.equal(seriesValue(text, 'shopchrem_sessions_open'), 1)
            assert.equal(seriesValue(text, 'shopchrem_session_events_total{event="opened"}'), 1)
            assert.ok(seriesValue(text, 'shopchrem_http_requests_total{status="200"}') >= 4)
            assert.ok(seriesValue(text, 'shopchrem_uptime_seconds') >= 0)
            await client.close()
        })
    })

    it('counts a closed session, and shows the same numbers as JSON', async () => {
        await withServer({}, async ({ url }) => {
            const client = await connect(url)
            await client.transport.terminateSession()
            await client.close()
            const json = await (await fetch(`${url}/metrics?format=json`)).json()
            assert.deepEqual([json.sessions.opened, json.sessions.closed, json.sessions.open], [1, 1, 0])
            assert.equal(typeof json.uptime_seconds, 'number')
            assert.deepEqual(Object.keys(json).sort(), ['refused', 'requests_by_status', 'sessions', 'tools', 'uptime_seconds'])
            assert.ok(json.requests_by_status['200'] >= 1)
        })
    })

    it('counts refused requests: no token, too many requests, and a full server', async () => {
        await withServer({ accessToken: 'metrics-token-1', rateLimitPerMinute: 3, maxSessions: 1 }, async ({ url }) => {
            const post = (headers = {}) =>
                fetch(`${url}/mcp`, { method: 'POST', headers: { ...MCP_HEADERS, ...headers }, body: JSON.stringify(INITIALIZE) })
            const authorized = { Authorization: 'Bearer metrics-token-1' }
            assert.equal((await post()).status, 401)
            assert.equal((await post(authorized)).status, 200)
            assert.equal((await post(authorized)).status, 503)
            assert.equal((await post(authorized)).status, 429)

            const text = await (await fetch(`${url}/metrics`, { headers: authorized })).text()
            assert.equal(seriesValue(text, 'shopchrem_requests_refused_total{reason="unauthorized"}'), 1)
            assert.equal(seriesValue(text, 'shopchrem_requests_refused_total{reason="rate_limited"}'), 1)
            assert.equal(seriesValue(text, 'shopchrem_session_events_total{event="rejected"}'), 1)
            assert.equal(seriesValue(text, 'shopchrem_http_requests_total{status="503"}'), 1)
        })
    })

    it('needs the access token when one is set, and counts a refused attempt', async () => {
        await withServer({ accessToken: 'metrics-token-1' }, async ({ url }) => {
            assert.equal((await fetch(`${url}/metrics`)).status, 401)
            assert.equal((await fetch(`${url}/metrics`, { headers: { Authorization: 'Bearer wrong' } })).status, 401)
            const response = await fetch(`${url}/metrics`, { headers: { Authorization: 'Bearer metrics-token-1' } })
            assert.equal(response.status, 200)
            assert.equal(seriesValue(await response.text(), 'shopchrem_requests_refused_total{reason="unauthorized"}'), 2)
            assert.equal((await fetch(`${url}/health`)).status, 200)
        })
    })

    it('is switched off with metricsEnabled: false, answering 404', async () => {
        await withServer({ metricsEnabled: false }, async ({ url }) => {
            assert.equal((await fetch(`${url}/metrics`)).status, 404)
            assert.equal((await fetch(`${url}/health`)).status, 200)
        })
    })

    it('accepts only GET, and does not count health checks or metrics requests as traffic', async () => {
        await withServer({}, async ({ url }) => {
            assert.equal((await fetch(`${url}/metrics`, { method: 'POST' })).status, 405)
            await fetch(`${url}/health`)
            await fetch(`${url}/metrics`)
            const json = await (await fetch(`${url}/metrics?format=json`)).json()
            assert.deepEqual(json.requests_by_status, {})
        })
    })

    it('never shows tool arguments or customer details', async () => {
        await withServer({}, async ({ url }) => {
            const client = await connect(url)
            await client.callTool({ name: 'add_to_cart', arguments: { variant_id: 4, quantity: 1 } })
            await client.callTool({ name: 'place_order', arguments: { customer: CUSTOMER, confirmed: true } })
            await client.callTool({
                name: 'add_review',
                arguments: { product_id: 3, rating: 5, text: 'Mail me at asha@example.com please.', author: 'Asha' },
            })
            const everything =
                (await (await fetch(`${url}/metrics`)).text()) + JSON.stringify(await (await fetch(`${url}/metrics?format=json`)).json())
            for (const secret of ['asha@example.com', '9876501234', '1 Test Street', 'Asha Rao', 'Mail me']) {
                assert.ok(!everything.includes(secret), `metrics contain ${secret}`)
            }
            assert.equal(seriesValue(everything, 'shopchrem_tool_calls_total{tool="place_order",outcome="ok"}'), 1)
            assert.equal(seriesValue(everything, 'shopchrem_tool_calls_total{tool="add_review",outcome="error"}'), 1)
            await client.close()
        })
    })

    it('counts an expired session', async () => {
        await withServer({ ttlMs: 20 }, async ({ url, app }) => {
            await fetch(`${url}/mcp`, { method: 'POST', headers: MCP_HEADERS, body: JSON.stringify(INITIALIZE) })
            await new Promise((resolve) => setTimeout(resolve, 60))
            app.sweepExpiredSessions()
            assert.equal(app.metrics.snapshot().sessions.expired, 1)
        })
    })
})
