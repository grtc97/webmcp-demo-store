import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createMetrics } from './metrics.js'

// Reads Prometheus text into { 'name{labels}': number }, and fails on any line that is not valid.
function parsePrometheus(text) {
    const series = {}
    for (const line of text.trim().split('\n')) {
        if (line.startsWith('# HELP ') || line.startsWith('# TYPE ')) {
            continue
        }
        const match = line.match(/^([a-z_]+(?:\{(?:[a-z_]+="(?:[^"\\]|\\.)*",?)*\})?) (-?\d+(?:\.\d+)?(?:e-?\d+)?)$/)
        assert.ok(match, `not a valid metric line: ${line}`)
        series[match[1]] = Number(match[2])
    }
    return series
}

describe('metrics', () => {
    it('counts requests by status, tool calls by outcome, and refusals and session events', () => {
        const metrics = createMetrics()
        metrics.recordRequest(200)
        metrics.recordRequest(200)
        metrics.recordRequest(404)
        metrics.recordToolCall({ name: 'get_cart', isError: false, milliseconds: 2, bytes: 100 })
        metrics.recordToolCall({ name: 'get_cart', isError: true, milliseconds: 3, bytes: 50 })
        metrics.recordSessionEvent('opened')
        metrics.recordSessionEvent('closed')
        metrics.recordRefused('rate_limited')

        const snapshot = metrics.snapshot({ sessionsOpen: 3 })
        assert.deepEqual(snapshot.requests_by_status, { 200: 2, 404: 1 })
        assert.deepEqual(snapshot.tools.get_cart, { calls: 2, errors: 1, total_seconds: 0.005, mean_ms: 2.5, result_bytes: 150 })
        assert.deepEqual(snapshot.sessions, { open: 3, opened: 1, closed: 1, expired: 0, rejected: 0 })
        assert.deepEqual(snapshot.refused, { rate_limited: 1, unauthorized: 0 })
    })

    it('refuses to count an event or refusal it does not know', () => {
        const metrics = createMetrics()
        assert.throws(() => metrics.recordSessionEvent('exploded'), /Unknown session event/)
        assert.throws(() => metrics.recordRefused('bored'), /Unknown refusal/)
    })

    it('reports uptime from the clock it is given', () => {
        const clock = { time: 1000 }
        const metrics = createMetrics({ now: () => clock.time })
        clock.time = 66_000
        assert.equal(metrics.snapshot().uptime_seconds, 65)
    })

    it('renders valid Prometheus text with the series a dashboard needs', () => {
        const metrics = createMetrics()
        metrics.recordRequest(200)
        metrics.recordToolCall({ name: 'search_products', isError: false, milliseconds: 4, bytes: 3000 })
        const series = parsePrometheus(metrics.renderPrometheus({ sessionsOpen: 2, memoryBytes: 123456 }))

        assert.equal(series['shopchrem_http_requests_total{status="200"}'], 1)
        assert.equal(series['shopchrem_sessions_open'], 2)
        assert.equal(series['shopchrem_process_resident_memory_bytes'], 123456)
        assert.equal(series['shopchrem_tool_calls_total{tool="search_products",outcome="ok"}'], 1)
        assert.equal(series['shopchrem_tool_calls_total{tool="search_products",outcome="error"}'], 0)
        assert.equal(series['shopchrem_tool_result_bytes_total{tool="search_products"}'], 3000)
        assert.equal(series['shopchrem_session_events_total{event="opened"}'], 0)
        assert.equal(series['shopchrem_requests_refused_total{reason="unauthorized"}'], 0)
    })

    it('builds a latency histogram whose buckets only grow and end at the call count', () => {
        const metrics = createMetrics()
        for (const milliseconds of [0.5, 4, 4, 30, 700, 9000]) {
            metrics.recordToolCall({ name: 'get_cart', isError: false, milliseconds, bytes: 1 })
        }
        const series = parsePrometheus(metrics.renderPrometheus())
        const bucket = (limit) => series[`shopchrem_tool_duration_seconds_bucket{tool="get_cart",le="${limit}"}`]
        assert.deepEqual([0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5].map(bucket), [1, 3, 3, 4, 4, 4, 5, 5])
        assert.equal(series['shopchrem_tool_duration_seconds_bucket{tool="get_cart",le="+Inf"}'], 6)
        assert.equal(series['shopchrem_tool_duration_seconds_count{tool="get_cart"}'], 6)
        assert.ok(Math.abs(series['shopchrem_tool_duration_seconds_sum{tool="get_cart"}'] - 9.7385) < 1e-9)
    })

    it('has HELP and TYPE lines for every metric and no tool series before any call', () => {
        const text = createMetrics().renderPrometheus()
        const names = [...text.matchAll(/^# TYPE (\S+) (\S+)$/gm)].map((match) => match[1])
        assert.ok(names.includes('shopchrem_tool_duration_seconds'))
        assert.equal(new Set(names).size, names.length)
        for (const name of names) {
            assert.ok(text.includes(`# HELP ${name} `), `${name} has no HELP line`)
        }
        assert.ok(!text.includes('tool="'))
        parsePrometheus(text)
    })

    it('escapes quotes, backslashes and new lines in label values', () => {
        const metrics = createMetrics()
        metrics.recordToolCall({ name: 'odd"name\\x\ny', isError: false, milliseconds: 1, bytes: 1 })
        const text = metrics.renderPrometheus()
        assert.ok(text.includes('tool="odd\\"name\\\\x\\ny"'))
        parsePrometheus(text)
    })

    it('holds no tool arguments or customer details: only names, counts, times and sizes', () => {
        const metrics = createMetrics()
        metrics.recordToolCall({ name: 'place_order', isError: false, milliseconds: 5, bytes: 400, args: { email: 'asha@example.com' } })
        const everything = JSON.stringify(metrics.snapshot()) + metrics.renderPrometheus()
        assert.ok(!everything.includes('asha@example.com'))
    })
})

describe('metrics rounding', () => {
    it('shows times to a fixed number of decimals, without floating-point noise', () => {
        const metrics = createMetrics()
        for (const milliseconds of [0.1, 0.2, 0.0437049999999999, 0.1]) {
            metrics.recordToolCall({ name: 'place_order', isError: false, milliseconds, bytes: 1 })
        }
        const text = metrics.renderPrometheus()
        const sum = text.match(/shopchrem_tool_duration_seconds_sum\{tool="place_order"\} (\S+)/)[1]
        assert.ok(sum.replace(/^0\./, '').length <= 6, `too many decimals: ${sum}`)
        assert.ok(!/(\d)\1{6,}/.test(text.replace(/^# .*$/gm, '')), 'a long run of the same digit points to floating-point noise')
        const tool = metrics.snapshot().tools.place_order
        assert.ok(String(tool.total_seconds).length <= 8)
        assert.ok(String(tool.mean_ms).split('.')[1]?.length <= 3)
    })
})
