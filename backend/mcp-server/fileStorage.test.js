import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'

import { createStore } from '../../shared/store.js'
import { createFileStorage } from './fileStorage.js'

const QUIET_LOGGER = { info() {}, warn() {}, error() {} }
const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

describe('file storage', () => {
    let folder
    let filePath
    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), 'shopchrem-'))
        filePath = join(folder, 'data', 'shop.json')
    })
    afterEach(() => rmSync(folder, { recursive: true, force: true }))

    it('starts empty, creates the folder, and saves and reloads values', () => {
        const storage = createFileStorage(filePath, { logger: QUIET_LOGGER })
        assert.equal(storage.getItem('missing'), null)
        storage.setItem('key', 'value')
        assert.equal(createFileStorage(filePath, { logger: QUIET_LOGGER }).getItem('key'), 'value')
    })

    it('is readable by its owner only, and leaves no temporary file behind', () => {
        createFileStorage(filePath, { logger: QUIET_LOGGER }).setItem('key', 'value')
        assert.equal(statSync(filePath).mode & 0o777, 0o600)
        assert.equal(existsSync(`${filePath}.${process.pid}.tmp`), false)
    })

    it('moves an unreadable file aside, warns, and starts a fresh shop', () => {
        createFileStorage(filePath, { logger: QUIET_LOGGER })
        writeFileSync(filePath, '{not json')
        const warnings = []
        const storage = createFileStorage(filePath, { logger: { ...QUIET_LOGGER, warn: (message) => warnings.push(message) } })
        assert.equal(storage.getItem('key'), null)
        assert.equal(readFileSync(`${filePath}.corrupt`, 'utf-8'), '{not json')
        assert.match(warnings[0], /Could not read/)
        storage.setItem('key', 'value')
        assert.equal(JSON.parse(readFileSync(filePath, 'utf-8')).key, 'value')
    })

    it('keeps a shop across a restart: cart, orders and stock', () => {
        const first = createStore(createFileStorage(filePath, { logger: QUIET_LOGGER }))
        const stockBefore = first.getVariant(4).quantity
        first.addToCart(4, 2)
        const order = first.placeOrder(CUSTOMER, { idempotencyKey: 'restart-key-01' })
        first.addToCart(4, 1)

        const second = createStore(createFileStorage(filePath, { logger: QUIET_LOGGER }))
        assert.equal(second.getOrders()[0].id, order.id)
        assert.equal(second.getVariant(4).quantity, stockBefore - 2)
        assert.equal(second.getCart().item_count, 1)
        assert.equal(second.placeOrder(CUSTOMER, { idempotencyKey: 'restart-key-01' }).replayed, true)
    })
})
