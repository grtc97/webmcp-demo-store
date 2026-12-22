// Entry point: reads settings, builds the server and starts listening.
// Each client session has its own shop unless MCP_DATA_FILE is set; see httpServer.js.
import { readFileSync } from 'node:fs'

import { createLogger } from '../../shared/logger.js'
import { createStore } from '../../shared/store.js'
import { createFileStorage } from './fileStorage.js'
import { createHttpServer } from './httpServer.js'
import { describeSettings, readSettings } from './settings.js'

const STORE_HTML_URL = new URL('../../dist/mcp-app/index.html', import.meta.url)

const logger = createLogger('MCP server')
const settings = readSettings()
settings.warnings.forEach((warning) => logger.warn(warning))

// Built by `npm run build:mcp`; read once at startup.
function readStoreHtml() {
    try {
        return readFileSync(STORE_HTML_URL, 'utf-8')
    } catch (error) {
        logger.error('dist/mcp-app/index.html is missing. Run `npm run build:mcp` first.', error.message)
        process.exit(1)
    }
}

// With a data file, every client shares one shop that is saved after each change.
function createSharedStore() {
    return settings.dataFile ? createStore(createFileStorage(settings.dataFile)) : undefined
}

const { httpServer, close } = createHttpServer({
    storeHtml: readStoreHtml(),
    ttlMs: settings.sessionTtlMinutes * 60 * 1000,
    maxSessions: settings.maxSessions,
    rateLimitPerMinute: settings.rateLimitPerMinute,
    accessToken: settings.accessToken,
    metricsEnabled: settings.metricsEnabled,
    sharedStore: createSharedStore(),
    logger,
})

httpServer.listen(settings.port, settings.host, () => {
    logger.info(`ShopChrem MCP server: http://${settings.host}:${settings.port}/mcp`)
    logger.info(describeSettings(settings))
})

async function shutDown() {
    logger.info('Shutting down')
    await close()
    process.exit(0)
}
process.on('SIGINT', shutDown)
process.on('SIGTERM', shutDown)
