import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { scoreProductData } from './aeoScore.js'
import seedProducts from './products.json' with { type: 'json' }

describe('AEO score', () => {
    const findSeed = (name) => seedProducts.find((product) => product.name === name)

    it('rates the two demo watches far apart', () => {
        const described = scoreProductData(findSeed('Pulse 3 Smartwatch with AMOLED Screen'))
        const vague = scoreProductData(findSeed('Smart Watch Ultra Max Plus'))
        assert.deepEqual([described.score, described.rating, described.issues], [100, 'Strong', []])
        assert.equal(vague.rating, 'Weak')
        assert.ok(vague.issues.some((issue) => /hype/.test(issue)))
        assert.ok(vague.issues.some((issue) => /vague/.test(issue)))
    })

    it('handles a product with no data at all', () => {
        const result = scoreProductData({})
        assert.equal(result.score, 10)
        assert.equal(result.rating, 'Weak')
        assert.ok(result.issues.length >= 3)
    })

    it('stays between 0 and 100 for every seed product', () => {
        for (const product of seedProducts) {
            const { score } = scoreProductData(product)
            assert.ok(score >= 0 && score <= 100, product.name)
        }
    })
})
