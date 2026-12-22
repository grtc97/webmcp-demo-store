// The HTTP side of the MCP server: routing, safety checks and per-client sessions.
// Each client that sends `initialize` gets its own shop. Later requests carry the
// Mcp-Session-Id header and are handed to that session's transport.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js'

import { createLogger } from '../../shared/logger.js'
import { createActions, createDemoStore } from './actions.js'
import { createResources } from './resources.js'
import { createMcpServer } from './server.js'
import { createMetrics } from './metrics.js'
import { createRateLimiter } from './rateLimiter.js'
import { currentRequestId, runWithRequestId } from './requestContext.js'
import { createSessionRegistry } from './sessions.js'

const MAX_BODY_BYTES = 1024 * 1024
const SESSION_HEADER = 'mcp-session-id'
const SWEEP_INTERVAL_MS = 60 * 1000

// Compares digests, so the time taken does not reveal how much of the token matched.
function isAccessTokenValid(authorizationHeader, accessToken) {
    const expected = createHash('sha256').update(`Bearer ${accessToken}`).digest()
    const given = createHash('sha256')
        .update(authorizationHeader ?? '')
        .digest()
    return timingSafeEqual(expected, given)
}

// What a request log line says about the JSON-RPC message, without any arguments.
function describeMessage(body) {
    if (Array.isArray(body)) {
        return 'batch'
    }
    const toolName = body?.method === 'tools/call' ? body.params?.name : undefined
    return toolName ? `tools/call:${toolName}` : (body?.method ?? '-')
}

function jsonRpcError(code, message) {
    return { jsonrpc: '2.0', error: { code, message }, id: null }
}

function sendJson(response, status, body, headers = {}) {
    response.writeHead(status, { 'Content-Type': 'application/json', ...headers })
    response.end(JSON.stringify(body))
}

// Reads the request body as JSON. Returns { error } instead of throwing, so the caller can answer.
async function readJsonBody(request) {
    const chunks = []
    let size = 0
    for await (const chunk of request) {
        size += chunk.length
        if (size > MAX_BODY_BYTES) {
            return { error: { status: 413, body: jsonRpcError(-32600, 'Request body is too large') } }
        }
        chunks.push(chunk)
    }
    try {
        return { body: JSON.parse(Buffer.concat(chunks).toString('utf-8')) }
    } catch {
        return { error: { status: 400, body: jsonRpcError(-32700, 'Request body is not valid JSON') } }
    }
}

export function createHttpServer({
    storeHtml,
    ttlMs,
    maxSessions,
    rateLimitPerMinute = 0,
    accessToken = '',
    metricsEnabled = true,
    sharedStore,
    logger = createLogger('MCP server'),
    now,
} = {}) {
    const registry = createSessionRegistry({ ttlMs, maxSessions, now })
    const rateLimiter = createRateLimiter({ limit: rateLimitPerMinute, now })
    const metrics = createMetrics({ now })

    async function closeEntry(entry) {
        try {
            await entry.transport.close()
            await entry.server.close()
        } catch (error) {
            logger.warn('Closing a session failed', error.message)
        }
    }

    function sweepExpiredSessions() {
        const expired = registry.removeExpired()
        expired.forEach((entry) => {
            metrics.recordSessionEvent('expired')
            logger.info(`Session expired (${registry.size()} open)`)
            closeEntry(entry)
        })
        return expired.length
    }

    function createSession() {
        // With a shared store (file mode) every session uses the same shop; otherwise each gets its own.
        const store = sharedStore ?? createDemoStore()
        const server = createMcpServer(createActions(store), storeHtml, {
            resources: createResources(store),
            onToolCall: ({ name, isError, milliseconds, bytes }) => {
                metrics.recordToolCall({ name, isError, milliseconds, bytes })
                logger.info(`req ${currentRequestId()} tool ${name} ${isError ? 'error' : 'ok'} ${Math.round(milliseconds)}ms ${bytes}B`)
            },
        })
        const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: randomUUID,
            enableJsonResponse: true,
            onsessioninitialized: (id) => {
                registry.add(id, { transport, server })
                metrics.recordSessionEvent('opened')
                logger.info(`Session opened (${registry.size()} open)`)
            },
        })
        // Set before connect(), which chains onto it.
        transport.onclose = () => {
            if (transport.sessionId && registry.remove(transport.sessionId)) {
                metrics.recordSessionEvent('closed')
                logger.info(`Session closed (${registry.size()} open)`)
            }
        }
        return { server, transport }
    }

    async function startSession(request, response, body) {
        sweepExpiredSessions()
        if (registry.isFull()) {
            metrics.recordSessionEvent('rejected')
            return sendJson(response, 503, jsonRpcError(-32000, 'Too many open sessions. Try again later.'), { 'Retry-After': '60' })
        }
        const { server, transport } = createSession()
        await server.connect(transport)
        return transport.handleRequest(request, response, body)
    }

    async function handlePost(request, response) {
        const { body, error } = await readJsonBody(request)
        if (error) {
            return sendJson(response, error.status, error.body)
        }
        request.messageLabel = describeMessage(body)

        const sessionId = request.headers[SESSION_HEADER]
        if (!sessionId) {
            if (isInitializeRequest(body)) {
                return startSession(request, response, body)
            }
            return sendJson(
                response,
                400,
                jsonRpcError(-32000, 'Send an initialize request first, then include its Mcp-Session-Id header.'),
            )
        }
        const entry = registry.get(sessionId)
        if (!entry) {
            return sendJson(response, 404, jsonRpcError(-32001, 'Session not found or expired. Start a new session with initialize.'))
        }
        return entry.transport.handleRequest(request, response, body)
    }

    async function handleDelete(request, response) {
        const entry = registry.get(request.headers[SESSION_HEADER])
        if (!entry) {
            return sendJson(response, 404, jsonRpcError(-32001, 'Session not found or expired.'))
        }
        return entry.transport.handleRequest(request, response)
    }

    // The counters, as Prometheus text or (with ?format=json) as JSON. Needs the access token when one is set.
    function handleMetrics(request, response) {
        if (request.method !== 'GET') {
            return sendJson(response, 405, { error: 'Use GET.' }, { Allow: 'GET' })
        }
        if (accessToken && !isAccessTokenValid(request.headers.authorization, accessToken)) {
            metrics.recordRefused('unauthorized')
            return sendJson(response, 401, { error: 'A valid access token is required.' }, { 'WWW-Authenticate': 'Bearer' })
        }
        const { searchParams } = new URL(request.url, 'http://localhost')
        if (searchParams.get('format') === 'json') {
            return sendJson(response, 200, metrics.snapshot({ sessionsOpen: registry.size() }))
        }
        response.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
        response.end(metrics.renderPrometheus({ sessionsOpen: registry.size() }))
    }

    async function routeRequest(request, response) {
        const { pathname } = new URL(request.url, 'http://localhost')

        if (pathname === '/health' && request.method === 'GET') {
            return sendJson(response, 200, { ok: true, name: 'shopchrem-demo', sessions: registry.size() })
        }
        if (metricsEnabled && pathname === '/metrics') {
            return handleMetrics(request, response)
        }
        if (pathname !== '/mcp') {
            return sendJson(response, 404, { error: 'Not found' })
        }
        if (request.headers.origin) {
            return sendJson(response, 403, { error: 'Browser origins are not allowed' })
        }
        const rate = rateLimiter.check(request.socket.remoteAddress)
        if (!rate.allowed) {
            metrics.recordRefused('rate_limited')
            return sendJson(response, 429, jsonRpcError(-32000, 'Too many requests. Try again shortly.'), {
                'Retry-After': String(rate.retryAfterSeconds),
            })
        }
        if (accessToken && !isAccessTokenValid(request.headers.authorization, accessToken)) {
            metrics.recordRefused('unauthorized')
            return sendJson(response, 401, jsonRpcError(-32000, 'A valid access token is required.'), { 'WWW-Authenticate': 'Bearer' })
        }
        if (request.method === 'POST') {
            return handlePost(request, response)
        }
        if (request.method === 'DELETE') {
            return handleDelete(request, response)
        }
        return sendJson(response, 405, { error: 'Use POST, or DELETE to end a session.' }, { Allow: 'POST, DELETE' })
    }

    const httpServer = createServer((request, response) => {
        const requestId = randomUUID().slice(0, 8)
        const startedAt = Date.now()
        response.setHeader('X-Request-Id', requestId)
        response.on('finish', () => {
            const isMonitoring = request.url.startsWith('/health') || request.url.startsWith('/metrics')
            if (!isMonitoring) {
                metrics.recordRequest(response.statusCode)
                logger.info(
                    `req ${requestId} ${request.method} ${request.url} ${request.messageLabel ?? '-'} ${response.statusCode} ${Date.now() - startedAt}ms`,
                )
            }
        })
        return runWithRequestId(requestId, async () => {
            try {
                await routeRequest(request, response)
            } catch (error) {
                logger.error(`req ${requestId} failed`, error)
                if (!response.headersSent) {
                    sendJson(response, 500, jsonRpcError(-32603, 'Internal server error'))
                }
            }
        })
    })

    const sweepTimer = setInterval(sweepExpiredSessions, SWEEP_INTERVAL_MS)
    sweepTimer.unref()

    async function close() {
        clearInterval(sweepTimer)
        await Promise.all(registry.ids().map((id) => closeEntry(registry.remove(id))))
        httpServer.closeAllConnections?.()
        await new Promise((resolve) => httpServer.close(resolve))
    }

    return { httpServer, registry, metrics, sweepExpiredSessions, close }
}
