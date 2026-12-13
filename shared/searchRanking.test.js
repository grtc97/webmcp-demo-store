import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { scoreProduct, sortByRelevance } from './searchRanking.js'

function makeProduct(overrides) {
    return { name: 'Item', category: 'Misc', description: '', specs: {}, variants: [], ...overrides }
}

describe('search ranking', () => {
    it('scores a name match above a description match', () => {
        const inName = scoreProduct(makeProduct({ name: 'Desk Lamp' }), ['lamp'])
        const inDescription = scoreProduct(makeProduct({ description: 'Goes well with a lamp.' }), ['lamp'])
        assert.ok(inName > inDescription)
    })

    it('scores a whole word above part of a word, and counts plurals as whole', () => {
        const whole = scoreProduct(makeProduct({ name: 'Phone' }), ['phone'])
        assert.equal(scoreProduct(makeProduct({ name: 'Phones' }), ['phone']), whole)
        assert.ok(scoreProduct(makeProduct({ name: 'Headphones' }), ['phone']) < whole)
    })

    it('does not reward repeating a word', () => {
        const once = scoreProduct(makeProduct({ description: 'tea' }), ['tea'])
        assert.equal(scoreProduct(makeProduct({ description: 'tea tea tea' }), ['tea']), once)
    })

    it('keeps the original order without a query and for equal scores', () => {
        const products = [makeProduct({ name: 'B tea' }), makeProduct({ name: 'A tea' })]
        assert.equal(sortByRelevance(products, []), products)
        assert.deepEqual(sortByRelevance(products, ['tea']), products)
    })
})
