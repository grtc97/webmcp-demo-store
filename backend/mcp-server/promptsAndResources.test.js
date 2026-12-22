import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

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

async function withClients(work) {
    const app = createHttpServer({ storeHtml: '<html></html>', logger: QUIET_LOGGER })
    await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${app.httpServer.address().port}`
    const clients = []
    const connect = async () => {
        const client = new Client({ name: 'test-client', version: '1.0.0' })
        await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)))
        clients.push(client)
        return client
    }
    try {
        await work(connect)
    } finally {
        await Promise.all(clients.map((client) => client.close()))
        await app.close()
    }
}

describe('MCP prompts and resources over HTTP', () => {
    it('lists the three prompts and returns their text, with the item filled in', async () => {
        await withClients(async (connect) => {
            const client = await connect()
            const { prompts } = await client.listPrompts()
            assert.deepEqual(prompts.map((prompt) => prompt.name).sort(), ['aeo_walkthrough', 'find_and_buy', 'shop_assistant'])
            assert.deepEqual(
                prompts.find((prompt) => prompt.name === 'find_and_buy').arguments.map((argument) => [argument.name, argument.required]),
                [['item', true]],
            )

            const rules = await client.getPrompt({ name: 'shop_assistant' })
            assert.equal(rules.messages[0].role, 'user')
            assert.match(rules.messages[0].content.text, /confirmed set to true/)

            const buy = await client.getPrompt({ name: 'find_and_buy', arguments: { item: 'wireless headphones' } })
            assert.match(buy.messages[0].content.text, /to buy: wireless headphones/)
        })
    })

    it('refuses a missing or oversized item', async () => {
        await withClients(async (connect) => {
            const client = await connect()
            await assert.rejects(client.getPrompt({ name: 'find_and_buy', arguments: {} }))
            await assert.rejects(client.getPrompt({ name: 'find_and_buy', arguments: { item: 'x'.repeat(101) } }))
            await assert.rejects(client.getPrompt({ name: 'no_such_prompt' }))
        })
    })

    it('lists the catalog and every product, and reads them', async () => {
        await withClients(async (connect) => {
            const client = await connect()
            const { resources } = await client.listResources()
            const uris = resources.map((resource) => resource.uri)
            assert.ok(uris.includes('shopchrem://catalog'))
            assert.ok(uris.includes('ui://shopchrem/store.html'))
            assert.equal(uris.filter((uri) => uri.startsWith('shopchrem://products/')).length, 29)
            assert.equal((await client.listResourceTemplates()).resourceTemplates[0].uriTemplate, 'shopchrem://products/{product_id}')

            const catalog = JSON.parse((await client.readResource({ uri: 'shopchrem://catalog' })).contents[0].text)
            assert.equal(catalog.total_products, 29)
            const product = JSON.parse((await client.readResource({ uri: 'shopchrem://products/28' })).contents[0].text)
            assert.equal(product.name, 'Pulse 3 Smartwatch with AMOLED Screen')
            await assert.rejects(client.readResource({ uri: 'shopchrem://products/999' }))
        })
    })

    it('shows each client the stock of its own shop', async () => {
        await withClients(async (connect) => {
            const first = await connect()
            const second = await connect()
            const stock = async (client) =>
                JSON.parse((await client.readResource({ uri: 'shopchrem://products/2' })).contents[0].text).variants[0].quantity
            const before = await stock(second)
            await first.callTool({ name: 'add_to_cart', arguments: { variant_id: 4, quantity: 3 } })
            await first.callTool({ name: 'place_order', arguments: { customer: CUSTOMER, confirmed: true } })
            assert.equal(await stock(first), before - 3)
            assert.equal(await stock(second), before)
        })
    })

    it('keeps the 16 tools', async () => {
        await withClients(async (connect) => {
            assert.equal((await (await connect()).listTools()).tools.length, 16)
        })
    })

    it("offers completions, and suggests names and ids from the client's own shop", async () => {
        await withClients(async (connect) => {
            const client = await connect()
            assert.ok(client.getServerCapabilities().completions, 'the server should say it supports completions')

            const items = await client.complete({
                ref: { type: 'ref/prompt', name: 'find_and_buy' },
                argument: { name: 'item', value: 'head' },
            })
            assert.ok(items.completion.values.includes('Wireless ANC Over-Ear Headphones'))

            const ids = await client.complete({
                ref: { type: 'ref/resource', uri: 'shopchrem://products/{product_id}' },
                argument: { name: 'product_id', value: '2' },
            })
            assert.deepEqual(ids.completion.values.slice(0, 3), ['2', '20', '21'])

            const nothing = await client.complete({
                ref: { type: 'ref/prompt', name: 'find_and_buy' },
                argument: { name: 'item', value: 'zzzzzz' },
            })
            assert.deepEqual(nothing.completion.values, [])
            const noArgument = await client.complete({
                ref: { type: 'ref/prompt', name: 'shop_assistant' },
                argument: { name: 'item', value: 'x' },
            })
            assert.deepEqual(noArgument.completion.values, [])
        })
    })

    it('still checks the item argument of find_and_buy after it became completable', async () => {
        await withClients(async (connect) => {
            const client = await connect()
            const buy = await client.getPrompt({ name: 'find_and_buy', arguments: { item: 'earbuds' } })
            assert.match(buy.messages[0].content.text, /to buy: earbuds/)
            await assert.rejects(client.getPrompt({ name: 'find_and_buy', arguments: { item: 'x'.repeat(101) } }))
        })
    })
})
