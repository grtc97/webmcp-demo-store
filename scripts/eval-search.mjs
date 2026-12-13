// Prints the search evaluation report. Run: npm run eval:search
// Exits with an error when a case that should pass does not.
import { SEARCH_CASES } from '../shared/evaluation/searchCases.js'
import { evaluateSearch, formatReport } from '../shared/evaluation/searchEval.js'
import { createLogger } from '../shared/logger.js'
import { createStore } from '../shared/store.js'

const logger = createLogger('search eval')

// A fresh in-memory shop, so results always come from the seed data.
function createSeedStore() {
    const memory = new Map()
    return createStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
}

try {
    const report = evaluateSearch(createSeedStore(), SEARCH_CASES)
    process.stdout.write(formatReport(report) + '\n')
    if (report.results.some((result) => !result.passed && !result.knownGap)) {
        process.exitCode = 1
    }
} catch (error) {
    logger.error('Evaluation could not run', error)
    process.exitCode = 1
}
