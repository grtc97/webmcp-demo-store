import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseQuery } from './searchMatching.js'
import { scoreProduct, sortByRelevance } from './searchRanking.js'

function makeProduct(overrides) {
    return { name: 'Item', category: 'Misc', description: '', specs: {}, variants: [], ...overrides }
}

describe('search ranking', () => {
    it('scores a name match above a description match', () => {
        const inName = scoreProduct(makeProduct({ name: 'Desk Lamp' }), parseQuery('lamp'))
        const inDescription = scoreProduct(makeProduct({ description: 'Goes well with a lamp.' }), parseQuery('lamp'))
        assert.ok(inName > inDescription)
    })

    it('scores a whole word above part of a word, and counts plurals as whole', () => {
        const whole = scoreProduct(makeProduct({ name: 'Phone' }), parseQuery('phone'))
        assert.equal(scoreProduct(makeProduct({ name: 'Phones' }), parseQuery('phone')), whole)
        assert.ok(scoreProduct(makeProduct({ name: 'Headphones' }), parseQuery('phone')) < whole)
    })

    it('does not reward repeating a word', () => {
        const once = scoreProduct(makeProduct({ description: 'tea' }), parseQuery('tea'))
        assert.equal(scoreProduct(makeProduct({ description: 'tea tea tea' }), parseQuery('tea')), once)
    })

    it('keeps the original order without a query and for equal scores', () => {
        const products = [makeProduct({ name: 'B tea' }), makeProduct({ name: 'A tea' })]
        assert.equal(sortByRelevance(products, parseQuery('')), products)
        assert.deepEqual(sortByRelevance(products, parseQuery('tea')), products)
    })

    it('scores a typo match above nothing but far below a real match', () => {
        const typo = scoreProduct(makeProduct({ name: 'Wireless Headphones' }), parseQuery('wireelss'))
        const real = scoreProduct(makeProduct({ name: 'Wireless Headphones' }), parseQuery('wireless'))
        assert.ok(typo > 0 && typo < real * 0.2, `${typo} vs ${real}`)
        assert.equal(scoreProduct(makeProduct({ name: 'Wooden Spoon' }), parseQuery('wireelss')), 0)
    })

    it('puts an exact match ahead of a typo match', () => {
        const typoMatch = makeProduct({ id: 1, name: 'Headphone Stand' })
        const exactMatch = makeProduct({ id: 2, name: 'Hedphones Case' })
        assert.deepEqual(
            sortByRelevance([typoMatch, exactMatch], parseQuery('hedphones')).map((product) => product.id),
            [2, 1],
        )
    })
})
