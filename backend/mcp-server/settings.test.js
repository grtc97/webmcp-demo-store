import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { describeSettings, readSettings } from './settings.js'

describe('settings', () => {
    it('uses safe defaults when nothing is set', () => {
        const settings = readSettings({})
        assert.deepEqual(
            [settings.host, settings.port, settings.sessionTtlMinutes, settings.maxSessions, settings.rateLimitPerMinute],
            ['127.0.0.1', 3001, 30, 100, 120],
        )
        assert.deepEqual([settings.accessToken, settings.dataFile, settings.warnings], ['', '', []])
    })

    it('reads values from the environment, and allows the rate limit to be switched off with 0', () => {
        const settings = readSettings({
            MCP_HOST: '0.0.0.0',
            MCP_PORT: '4000',
            MCP_MAX_SESSIONS: '5',
            MCP_RATE_LIMIT_PER_MINUTE: '0',
            MCP_ACCESS_TOKEN: 'abc',
            MCP_DATA_FILE: '/data/shop.json',
        })
        assert.deepEqual([settings.host, settings.port, settings.maxSessions, settings.rateLimitPerMinute], ['0.0.0.0', 4000, 5, 0])
        assert.deepEqual([settings.accessToken, settings.dataFile], ['abc', '/data/shop.json'])
        assert.deepEqual(settings.warnings, [])
    })

    it('falls back to the default and warns on a bad number', () => {
        const settings = readSettings({
            MCP_PORT: 'abc',
            MCP_MAX_SESSIONS: '-3',
            MCP_SESSION_TTL_MINUTES: '1.5',
            MCP_RATE_LIMIT_PER_MINUTE: '-1',
        })
        assert.deepEqual(
            [settings.port, settings.maxSessions, settings.sessionTtlMinutes, settings.rateLimitPerMinute],
            [3001, 100, 30, 120],
        )
        assert.equal(settings.warnings.length, 4)
        assert.match(settings.warnings[0], /MCP_PORT="abc"/)
    })

    it('turns metrics on by default, off with off, false, 0 or no, and warns about anything else', () => {
        assert.equal(readSettings({}).metricsEnabled, true)
        for (const value of ['off', 'OFF', 'false', '0', 'no', ' off ']) {
            assert.equal(readSettings({ MCP_METRICS: value }).metricsEnabled, false, value)
        }
        for (const value of ['on', 'true', '1', 'yes', '']) {
            assert.deepEqual(
                [readSettings({ MCP_METRICS: value }).metricsEnabled, readSettings({ MCP_METRICS: value }).warnings],
                [true, []],
                value,
            )
        }
        const odd = readSettings({ MCP_METRICS: 'maybe' })
        assert.deepEqual([odd.metricsEnabled, odd.warnings.length], [true, 1])
        assert.match(odd.warnings[0], /MCP_METRICS="maybe"/)
        assert.match(describeSettings(readSettings({ MCP_METRICS: 'off' })), /metrics: off/)
        assert.match(describeSettings(readSettings({})), /metrics: on at \/metrics/)
    })

    it('describes the settings for the log without the access token', () => {
        const text = describeSettings(readSettings({ MCP_ACCESS_TOKEN: 'super-secret-token', MCP_DATA_FILE: '/data/shop.json' }))
        assert.ok(!text.includes('super-secret-token'))
        assert.match(text, /access token: required/)
        assert.match(text, /one shared shop saved in \/data\/shop\.json/)
        assert.match(describeSettings(readSettings({})), /in memory, one shop per session/)
    })
})
