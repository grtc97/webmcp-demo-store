// Reads the server settings from environment variables. A bad value never stops the
// server: it falls back to the default and reports a warning.
const DEFAULTS = {
    MCP_HOST: '127.0.0.1',
    MCP_PORT: 3001,
    MCP_SESSION_TTL_MINUTES: 30,
    MCP_MAX_SESSIONS: 100,
    MCP_RATE_LIMIT_PER_MINUTE: 120,
}

function readWholeNumber(env, name, { min }, warnings) {
    const raw = env[name]
    if (raw === undefined || raw === '') {
        return DEFAULTS[name]
    }
    const value = Number(raw)
    if (!Number.isInteger(value) || value < min) {
        warnings.push(`${name}="${raw}" is not a whole number of at least ${min}. Using ${DEFAULTS[name]}.`)
        return DEFAULTS[name]
    }
    return value
}

const SWITCH_ON = ['on', 'true', '1', 'yes']
const SWITCH_OFF = ['off', 'false', '0', 'no']

// An on/off setting. Empty or missing means on; anything unrecognised means on, with a warning.
function readSwitch(env, name, warnings) {
    const raw = String(env[name] ?? '')
        .trim()
        .toLowerCase()
    if (raw === '' || SWITCH_ON.includes(raw)) {
        return true
    }
    if (SWITCH_OFF.includes(raw)) {
        return false
    }
    warnings.push(`${name}="${env[name]}" is not on or off. Using on.`)
    return true
}

export function readSettings(env = process.env) {
    const warnings = []
    return {
        host: env.MCP_HOST || DEFAULTS.MCP_HOST,
        port: readWholeNumber(env, 'MCP_PORT', { min: 1 }, warnings),
        sessionTtlMinutes: readWholeNumber(env, 'MCP_SESSION_TTL_MINUTES', { min: 1 }, warnings),
        maxSessions: readWholeNumber(env, 'MCP_MAX_SESSIONS', { min: 1 }, warnings),
        rateLimitPerMinute: readWholeNumber(env, 'MCP_RATE_LIMIT_PER_MINUTE', { min: 0 }, warnings),
        accessToken: env.MCP_ACCESS_TOKEN || '',
        metricsEnabled: readSwitch(env, 'MCP_METRICS', warnings),
        dataFile: env.MCP_DATA_FILE || '',
        warnings,
    }
}

// A line for the startup log. The access token itself is never included.
export function describeSettings(settings) {
    return [
        `sessions: up to ${settings.maxSessions}, idle limit ${settings.sessionTtlMinutes} min`,
        `rate limit: ${settings.rateLimitPerMinute ? `${settings.rateLimitPerMinute} requests per minute per address` : 'off'}`,
        `access token: ${settings.accessToken ? 'required' : 'not required'}`,
        `metrics: ${settings.metricsEnabled ? 'on at /metrics' : 'off'}`,
        `storage: ${settings.dataFile ? `one shared shop saved in ${settings.dataFile}` : 'in memory, one shop per session'}`,
    ].join(' | ')
}
