import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createSessionRegistry } from './sessions.js'

function createClock(start = 0) {
    const clock = { time: start, now: () => clock.time }
    return clock
}

describe('session registry', () => {
    it('adds, finds and removes sessions', () => {
        const registry = createSessionRegistry()
        registry.add('a', { label: 'first' })
        assert.equal(registry.get('a').label, 'first')
        assert.equal(registry.size(), 1)
        assert.equal(registry.remove('a').label, 'first')
        assert.equal(registry.get('a'), undefined)
        assert.equal(registry.remove('a'), undefined)
    })

    it('expires sessions that were idle longer than the time limit', () => {
        const clock = createClock()
        const registry = createSessionRegistry({ ttlMs: 1000, now: clock.now })
        registry.add('old', {})
        clock.time = 1001
        registry.add('new', {})
        const expired = registry.removeExpired()
        assert.deepEqual(
            expired.map((entry) => entry.id),
            ['old'],
        )
        assert.deepEqual(registry.ids(), ['new'])
    })

    it('keeps a session alive while it is being used', () => {
        const clock = createClock()
        const registry = createSessionRegistry({ ttlMs: 1000, now: clock.now })
        registry.add('busy', {})
        clock.time = 900
        registry.get('busy')
        clock.time = 1500
        assert.deepEqual(registry.removeExpired(), [])
        clock.time = 2001
        assert.equal(registry.removeExpired().length, 1)
    })

    it('reports when it is full', () => {
        const registry = createSessionRegistry({ maxSessions: 2 })
        registry.add('a', {})
        assert.equal(registry.isFull(), false)
        registry.add('b', {})
        assert.equal(registry.isFull(), true)
        registry.remove('a')
        assert.equal(registry.isFull(), false)
    })
})
