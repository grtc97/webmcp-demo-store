// Prints the discoverability report. Run: npm run eval:discoverability
import { evaluateDiscoverability, formatDiscoverabilityReport } from '../shared/evaluation/discoverability.js'
import { createLogger } from '../shared/logger.js'
import { createStore } from '../shared/store.js'

const logger = createLogger('discoverability')

// A fresh in-memory shop, so results always come from the seed data.
function createSeedStore() {
    const memory = new Map()
    return createStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
}

try {
    process.stdout.write(formatDiscoverabilityReport(evaluateDiscoverability(createSeedStore())) + '\n')
} catch (error) {
    logger.error('Report could not run', error)
    process.exitCode = 1
}
