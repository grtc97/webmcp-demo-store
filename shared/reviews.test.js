import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { containsPersonalDetails, sortReviews, summarizeRatings, validateReviewInput } from './reviews.js'

const GOOD = { rating: 4, title: 'Works well', text: 'Does what it says, and it arrived quickly.', author: 'Asha' }

describe('review validation', () => {
    it('accepts a good review and cleans up spaces, and the title is optional', () => {
        assert.deepEqual(validateReviewInput({ ...GOOD, text: '  Does what it says, and it arrived quickly.  ', author: ' Asha ' }), GOOD)
        assert.equal(validateReviewInput({ ...GOOD, title: undefined }).title, '')
        assert.equal(validateReviewInput({ ...GOOD, rating: '5' }).rating, 5)
    })

    it('needs a whole rating from 1 to 5', () => {
        for (const rating of [0, 6, 2.5, 'x', '', null, undefined]) {
            assert.throws(() => validateReviewInput({ ...GOOD, rating }), /rating must be a whole number from 1 to 5/, String(rating))
        }
    })

    it('limits the length of the text, title and author', () => {
        assert.throws(() => validateReviewInput({ ...GOOD, text: 'too short' }), /10 to 500 characters/)
        assert.throws(() => validateReviewInput({ ...GOOD, text: 'x'.repeat(501) }), /10 to 500 characters/)
        assert.doesNotThrow(() => validateReviewInput({ ...GOOD, text: 'x'.repeat(500) }))
        assert.throws(() => validateReviewInput({ ...GOOD, title: 'x'.repeat(81) }), /title must be at most 80/)
        assert.throws(() => validateReviewInput({ ...GOOD, author: '' }), /author must be 1 to 40/)
        assert.throws(() => validateReviewInput({ ...GOOD, author: 'x'.repeat(41) }), /author must be 1 to 40/)
        assert.throws(() => validateReviewInput(), /rating/)
    })

    it('refuses email addresses and phone numbers anywhere in a review', () => {
        assert.throws(() => validateReviewInput({ ...GOOD, text: 'Contact me at asha@example.com for details.' }), /Reviews are public/)
        assert.throws(() => validateReviewInput({ ...GOOD, text: 'Call me on 99999 99999 if you like.' }), /Reviews are public/)
        assert.throws(() => validateReviewInput({ ...GOOD, title: 'asha@example.com' }), /Reviews are public/)
        assert.throws(() => validateReviewInput({ ...GOOD, author: 'Asha 9999999999' }), /Reviews are public/)
    })

    it('does not mistake ordinary numbers for a phone number', () => {
        assert.equal(containsPersonalDetails('Lasts 10 days on a charge, 5 ATM rated, costs 4,799.'), false)
        assert.equal(containsPersonalDetails('Bought 3 of them for 1,299 each.'), false)
        assert.equal(containsPersonalDetails('+91 (999) 999-9999'), true)
        assert.equal(containsPersonalDetails('write to me@home.in'), true)
    })
})

describe('rating summary', () => {
    const reviews = [{ rating: 5 }, { rating: 4 }, { rating: 4 }, { rating: 1 }]

    it('counts, averages to one decimal and shows how many of each rating', () => {
        assert.deepEqual(summarizeRatings(reviews), { count: 4, average: 3.5, distribution: { 1: 1, 2: 0, 3: 0, 4: 2, 5: 1 } })
        assert.equal(summarizeRatings([{ rating: 5 }, { rating: 4 }, { rating: 4 }]).average, 4.3)
    })

    it('reports no average when there are no reviews', () => {
        assert.deepEqual(summarizeRatings([]), { count: 0, average: null, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } })
    })
})

describe('review order', () => {
    const reviews = [
        { id: 'a', rating: 3, created_at: '2026-01-01T00:00:00.000Z' },
        { id: 'b', rating: 5, created_at: '2026-03-01T00:00:00.000Z' },
        { id: 'c', rating: 5, created_at: '2026-02-01T00:00:00.000Z' },
        { id: 'd', rating: 1, created_at: '2026-04-01T00:00:00.000Z' },
    ]
    const ids = (list) => list.map((review) => review.id)

    it('puts the newest first by default, the highest or the lowest first on request', () => {
        assert.deepEqual(ids(sortReviews(reviews)), ['d', 'b', 'c', 'a'])
        assert.deepEqual(ids(sortReviews(reviews, 'highest')), ['b', 'c', 'a', 'd'])
        assert.deepEqual(ids(sortReviews(reviews, 'lowest')), ['d', 'a', 'b', 'c'])
    })

    it('returns a copy and leaves the original alone', () => {
        const before = ids(reviews)
        sortReviews(reviews, 'highest')
        assert.deepEqual(ids(reviews), before)
    })
})
