import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

import { createStore } from '../../shared/store.js'
import { createFileStorage } from './fileStorage.js'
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

// Starts a server whose shop is saved in `filePath`, the way index.js does with MCP_DATA_FILE.
async function startPersistentServer(filePath) {
    const sharedStore = createStore(createFileStorage(filePath, { logger: QUIET_LOGGER }))
    const app = createHttpServer({ storeHtml: '<html></html>', sharedStore, logger: QUIET_LOGGER })
    await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
    return { app, url: `http://127.0.0.1:${app.httpServer.address().port}` }
}

async function connect(url) {
    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)))
    return client
}

describe('MCP server with a data file', () => {
    it('keeps orders across a restart, and shares the shop between clients while it runs', async () => {
        const folder = mkdtempSync(join(tmpdir(), 'shopchrem-'))
        const filePath = join(folder, 'shop.json')
        try {
            const first = await startPersistentServer(filePath)
            const clientA = await connect(first.url)
            const clientB = await connect(first.url)
            await clientA.callTool({ name: 'add_to_cart', arguments: { variant_id: 4, quantity: 2 } })
            assert.equal((await clientB.callTool({ name: 'get_cart', arguments: {} })).structuredContent.cart.item_count, 2)
            await clientA.callTool({
                name: 'place_order',
                arguments: { customer: CUSTOMER, confirmed: true, idempotency_key: 'persist-key-01' },
            })
            await clientA.close()
            await clientB.close()
            await first.app.close()

            const second = await startPersistentServer(filePath)
            const clientC = await connect(second.url)
            const orders = (await clientC.callTool({ name: 'get_orders', arguments: {} })).structuredContent.orders
            assert.equal(orders.length, 1)
            const retry = await clientC.callTool({ name: 'add_to_cart', arguments: { variant_id: 4, quantity: 1 } })
            assert.equal(retry.structuredContent.cart.item_count, 1)
            const replay = await clientC.callTool({
                name: 'place_order',
                arguments: { customer: CUSTOMER, confirmed: true, idempotency_key: 'persist-key-01' },
            })
            assert.equal(replay.structuredContent.order.replayed, true)
            assert.equal((await clientC.callTool({ name: 'get_orders', arguments: {} })).structuredContent.orders.length, 1)
            await clientC.close()
            await second.app.close()
        } finally {
            rmSync(folder, { recursive: true, force: true })
        }
    })
})
