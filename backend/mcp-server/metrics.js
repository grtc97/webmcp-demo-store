// In-memory counters for the MCP server, shown at /metrics in the Prometheus text format
// (or as JSON). Nothing is stored on disk, nothing is sent anywhere, and the counters hold
// no tool arguments or customer data: only names, counts, times and sizes.
//
// Every label has a small, fixed set of values (16 tools, a few status codes), so the
// numbers cannot grow without bound.
const LATENCY_BUCKETS_SECONDS = [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5]
const SESSION_EVENTS = ['opened', 'closed', 'expired', 'rejected']

function escapeLabel(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

function formatLabels(labels) {
    const parts = Object.entries(labels).map(([name, value]) => `${name}="${escapeLabel(value)}"`)
    return parts.length ? `{${parts.join(',')}}` : ''
}

// Times are shown to a fixed number of decimals, so floating-point noise such as 0.0003437049999999999 never reaches the output.
function roundTo(value, decimals) {
    return Number(value.toFixed(decimals))
}

function createToolStats() {
    return { ok: 0, error: 0, bytes: 0, seconds: 0, buckets: LATENCY_BUCKETS_SECONDS.map(() => 0) }
}

export function createMetrics({ now = Date.now } = {}) {
    const startedAt = now()
    const requestsByStatus = new Map()
    const toolStats = new Map()
    const sessionEvents = Object.fromEntries(SESSION_EVENTS.map((event) => [event, 0]))
    const refused = { rate_limited: 0, unauthorized: 0 }

    function recordRequest(statusCode) {
        requestsByStatus.set(statusCode, (requestsByStatus.get(statusCode) ?? 0) + 1)
    }

    function recordToolCall({ name, isError, milliseconds, bytes }) {
        if (!toolStats.has(name)) {
            toolStats.set(name, createToolStats())
        }
        const stats = toolStats.get(name)
        const seconds = milliseconds / 1000
        stats[isError ? 'error' : 'ok']++
        stats.bytes += bytes
        stats.seconds += seconds
        // Each call is counted in the first bucket it fits in; the cumulative form is built when shown.
        const bucket = LATENCY_BUCKETS_SECONDS.findIndex((limit) => seconds <= limit)
        if (bucket !== -1) {
            stats.buckets[bucket]++
        }
    }

    function recordSessionEvent(event) {
        if (!(event in sessionEvents)) {
            throw new Error(`Unknown session event: ${event}`)
        }
        sessionEvents[event]++
    }

    function recordRefused(kind) {
        if (!(kind in refused)) {
            throw new Error(`Unknown refusal: ${kind}`)
        }
        refused[kind]++
    }

    function uptimeSeconds() {
        return Math.round((now() - startedAt) / 1000)
    }

    // The same numbers as plain data.
    function snapshot({ sessionsOpen = 0 } = {}) {
        const tools = {}
        for (const [name, stats] of [...toolStats].sort(([first], [second]) => first.localeCompare(second))) {
            const calls = stats.ok + stats.error
            tools[name] = {
                calls,
                errors: stats.error,
                total_seconds: roundTo(stats.seconds, 6),
                mean_ms: calls ? roundTo((stats.seconds / calls) * 1000, 3) : 0,
                result_bytes: stats.bytes,
            }
        }
        return {
            uptime_seconds: uptimeSeconds(),
            requests_by_status: Object.fromEntries([...requestsByStatus].sort(([first], [second]) => first - second)),
            tools,
            sessions: { open: sessionsOpen, ...sessionEvents },
            refused: { ...refused },
        }
    }

    // The Prometheus text format: one `name{labels} value` line per series, with HELP and TYPE lines.
    function renderPrometheus({ sessionsOpen = 0, memoryBytes = process.memoryUsage().rss } = {}) {
        const lines = []
        const add = (name, type, help, series) => {
            lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`)
            series.forEach(([labels, value]) => lines.push(`${name}${formatLabels(labels)} ${value}`))
        }

        add('shopchrem_uptime_seconds', 'gauge', 'Seconds since the server started.', [[{}, uptimeSeconds()]])
        add('shopchrem_process_resident_memory_bytes', 'gauge', 'Resident memory of the server process.', [[{}, memoryBytes]])
        add(
            'shopchrem_http_requests_total',
            'counter',
            'MCP requests answered, by HTTP status (health and metrics requests are not counted).',
            [...requestsByStatus].sort(([first], [second]) => first - second).map(([status, count]) => [{ status }, count]),
        )
        add('shopchrem_sessions_open', 'gauge', 'MCP sessions open now.', [[{}, sessionsOpen]])
        add(
            'shopchrem_session_events_total',
            'counter',
            'Session events.',
            SESSION_EVENTS.map((event) => [{ event }, sessionEvents[event]]),
        )
        add(
            'shopchrem_requests_refused_total',
            'counter',
            'Requests refused before reaching a tool.',
            Object.entries(refused).map(([reason, count]) => [{ reason }, count]),
        )

        const sortedTools = [...toolStats].sort(([first], [second]) => first.localeCompare(second))
        add(
            'shopchrem_tool_calls_total',
            'counter',
            'Tool calls, by tool and outcome.',
            sortedTools.flatMap(([tool, stats]) => [
                [{ tool, outcome: 'ok' }, stats.ok],
                [{ tool, outcome: 'error' }, stats.error],
            ]),
        )
        add(
            'shopchrem_tool_result_bytes_total',
            'counter',
            'Characters of text returned to the model, by tool.',
            sortedTools.map(([tool, stats]) => [{ tool }, stats.bytes]),
        )

        lines.push('# HELP shopchrem_tool_duration_seconds Time a tool call took.', '# TYPE shopchrem_tool_duration_seconds histogram')
        for (const [tool, stats] of sortedTools) {
            let cumulative = 0
            LATENCY_BUCKETS_SECONDS.forEach((limit, index) => {
                cumulative += stats.buckets[index]
                lines.push(`shopchrem_tool_duration_seconds_bucket${formatLabels({ tool, le: limit })} ${cumulative}`)
            })
            const calls = stats.ok + stats.error
            lines.push(`shopchrem_tool_duration_seconds_bucket${formatLabels({ tool, le: '+Inf' })} ${calls}`)
            lines.push(`shopchrem_tool_duration_seconds_sum${formatLabels({ tool })} ${roundTo(stats.seconds, 6)}`)
            lines.push(`shopchrem_tool_duration_seconds_count${formatLabels({ tool })} ${calls}`)
        }
        return lines.join('\n') + '\n'
    }

    return { recordRequest, recordToolCall, recordSessionEvent, recordRefused, snapshot, renderPrometheus }
}
