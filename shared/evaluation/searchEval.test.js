import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createStore } from '../store.js'
import { SEARCH_CASES } from './searchCases.js'
import { evaluateSearch, scoreCase } from './searchEval.js'

function createSeedStore() {
    const memory = new Map()
    return createStore({ getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) })
}

describe('search evaluation', () => {
    const report = evaluateSearch(createSeedStore(), SEARCH_CASES)

    it('has 15 cases with unique ids', () => {
        assert.equal(SEARCH_CASES.length, 15)
        assert.equal(new Set(SEARCH_CASES.map((testCase) => testCase.id)).size, 15)
    })

    it('passes every case that is not a known gap', () => {
        const failed = report.results.filter((result) => !result.passed && !result.knownGap).map((result) => result.id)
        assert.deepEqual(failed, [])
    })

    // Guards matching and ranking. Both rates are 100% today; one slip still passes, two do not.
    it('keeps an expected product in first place for nearly every case', () => {
        assert.ok(report.topRate >= 14 / 15, `first place rate fell to ${report.topRate}`)
        assert.ok(report.meanReciprocalRank >= 0.95, `MRR fell to ${report.meanReciprocalRank}`)
    })

    it('fails a case when a forbidden product comes back', () => {
        const store = { search: () => [{ name: 'Good' }, { name: 'Bad' }] }
        const result = scoreCase(store, { id: 'x', filters: {}, expected: ['Good'], forbidden: ['Bad'] })
        assert.equal(result.passed, false)
    })
})
