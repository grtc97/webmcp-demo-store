import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createRateLimiter } from './rateLimiter.js'

describe('rate limiter', () => {
    it('allows up to the limit in a window, then refuses with a wait time', () => {
        const clock = { time: 0 }
        const limiter = createRateLimiter({ limit: 2, windowMs: 60000, now: () => clock.time })
        assert.equal(limiter.check('a').allowed, true)
        assert.equal(limiter.check('a').allowed, true)
        const refused = limiter.check('a')
        assert.deepEqual([refused.allowed, refused.retryAfterSeconds], [false, 60])
    })

    it('counts each client separately and starts a new window when the old one ends', () => {
        const clock = { time: 0 }
        const limiter = createRateLimiter({ limit: 1, windowMs: 1000, now: () => clock.time })
        assert.equal(limiter.check('a').allowed, true)
        assert.equal(limiter.check('b').allowed, true)
        assert.equal(limiter.check('a').allowed, false)
        clock.time = 1001
        assert.equal(limiter.check('a').allowed, true)
    })

    it('is off when the limit is 0 or missing', () => {
        const limiter = createRateLimiter({ limit: 0 })
        for (let call = 0; call < 500; call++) {
            assert.equal(limiter.check('a').allowed, true)
        }
        assert.equal(limiter.size(), 0)
    })

    it('forgets finished windows once many clients have been seen', () => {
        const clock = { time: 0 }
        const limiter = createRateLimiter({ limit: 5, windowMs: 1000, now: () => clock.time })
        for (let client = 0; client < 1100; client++) {
            limiter.check(`client-${client}`)
        }
        clock.time = 5000
        limiter.check('new-client')
        assert.ok(limiter.size() < 10)
    })
})
