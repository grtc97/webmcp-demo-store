import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
    allowedTypos,
    containsFuzzyWord,
    containsWholeWord,
    editDistance,
    matchesAllTerms,
    parseQuery,
    termMatches,
} from './searchMatching.js'

const words = (query) => parseQuery(query).map((term) => term.word)
const alternativeTexts = (query) => parseQuery(query)[0].alternatives.map((alternative) => alternative.text)

describe('search matching', () => {
    it('ignores filler words and punctuation', () => {
        assert.deepEqual(words('shoes for running'), ['shoes', 'running'])
        assert.deepEqual(words('Does it work with an iPhone?'), ['work', 'iphone'])
        assert.deepEqual(words('  wireless,   headphones! '), ['wireless', 'headphones'])
    })

    it('keeps a query that is only filler words, instead of matching everything', () => {
        assert.deepEqual(words('for the'), ['for', 'the'])
        assert.deepEqual(words(''), [])
    })

    it('lets a plural match its singular, and leaves short words alone', () => {
        assert.deepEqual(alternativeTexts('shoes'), ['shoes', 'shoe', 'sneakers', 'sneaker', 'trainers', 'trainer', 'footwear'])
        assert.deepEqual(alternativeTexts('bus'), ['bus'])
        assert.ok(alternativeTexts('boxes').includes('box'))
        assert.ok(alternativeTexts('watches').includes('watch'))
        assert.ok(!alternativeTexts('shoes').includes('sho'))
    })

    it('adds synonyms, from the plural or the singular, and not for unrelated words', () => {
        assert.ok(alternativeTexts('earphones').includes('headphones'))
        assert.ok(alternativeTexts('earbud').includes('headphones'))
        assert.ok(alternativeTexts('shoe').includes('sneakers'))
        assert.ok(alternativeTexts('charger').includes('power bank'))
        assert.deepEqual(alternativeTexts('kettle'), ['kettle'])
    })

    it('counts the typed word at full strength and a synonym a little less', () => {
        const { alternatives } = parseQuery('earphones')[0]
        const synonyms = alternatives.filter((alternative) => alternative.wholeWordOnly)
        assert.ok(synonyms.length > 0)
        assert.ok(synonyms.every((alternative) => alternative.factor < 1))
        assert.ok(alternatives.filter((alternative) => !alternative.wholeWordOnly).every((alternative) => alternative.factor === 1))
    })

    it('matches a synonym only as a whole word, so "tee" does not match "steel"', () => {
        const [term] = parseQuery('tshirt')
        assert.equal(termMatches('everyday cotton tee', term), true)
        assert.equal(termMatches('insulated steel flask', term), false)
        assert.equal(termMatches('everyday cotton tees', term), true)
    })

    it('still matches a typed word inside a longer word, as before', () => {
        assert.equal(termMatches('lightweight trainers', parseQuery('weight')[0]), true)
    })

    it('needs every term to be found', () => {
        assert.equal(matchesAllTerms('daily running sneakers', parseQuery('shoes for running')), true)
        assert.equal(matchesAllTerms('daily running sneakers', parseQuery('shoes for swimming')), false)
        assert.equal(matchesAllTerms('anything', parseQuery('')), true)
    })

    it('finds whole words and phrases, with an optional plural', () => {
        assert.equal(containsWholeWord('a power bank for travel', 'power bank'), true)
        assert.equal(containsWholeWord('headphones', 'headphone'), true)
        assert.equal(containsWholeWord('steel', 'tee'), false)
        assert.equal(containsWholeWord('c++ code', 'c++'), true)
    })
})

describe('edit distance', () => {
    it('counts added, missing and changed letters, and swapped neighbours as one slip each', () => {
        assert.equal(editDistance('headphones', 'headphones', 2), 0)
        assert.equal(editDistance('hedphones', 'headphones', 2), 1)
        assert.equal(editDistance('smartwach', 'smartwatch', 2), 1)
        assert.equal(editDistance('sneekers', 'sneakers', 2), 1)
        assert.equal(editDistance('lapotp', 'laptop', 2), 1)
        assert.equal(editDistance('headfones', 'headphones', 2), 2)
    })

    it('stops early and reports more than the limit when words are far apart', () => {
        assert.ok(editDistance('kettle', 'speaker', 1) > 1)
        assert.ok(editDistance('a', 'abcdef', 2) > 2)
        assert.equal(editDistance('', 'ab', 2), 2)
    })

    it('allows one slip in a short word and two from eight letters', () => {
        assert.deepEqual([allowedTypos('kettle'), allowedTypos('sneakers'), allowedTypos('headphones')], [1, 2, 2])
    })
})

describe('typo tolerance', () => {
    const text = 'wireless anc over-ear headphones with a 30 hour battery'

    it('finds a word with one slip, and needs the same first letter', () => {
        assert.equal(containsFuzzyWord(text, 'hedphones'), true)
        assert.equal(containsFuzzyWord(text, 'wireles'), true)
        assert.equal(containsFuzzyWord(text, 'eadphones'), false)
        assert.equal(containsFuzzyWord(text, 'speaker'), false)
    })

    it('applies only to plain words of 5 or more letters', () => {
        assert.equal(parseQuery('hedphones')[0].fuzzy, true)
        assert.equal(parseQuery('shoe')[0].fuzzy, false)
        assert.equal(parseQuery('128gb')[0].fuzzy, false)
        assert.equal(parseQuery('t-shirt')[0].fuzzy, false)
    })

    it('lets a term match through a typo, and not through an unrelated word', () => {
        assert.equal(termMatches(text, parseQuery('hedphones')[0]), true)
        assert.equal(termMatches(text, parseQuery('zzzzzz')[0]), false)
        assert.equal(matchesAllTerms(text, parseQuery('hedphones batery')), true)
        assert.equal(matchesAllTerms(text, parseQuery('hedphones speaker')), false)
    })

    it('never treats a word the shop already uses as a typo', () => {
        const knownWords = new Set(['sneakers', 'speakers', 'white', 'while'])
        assert.equal(parseQuery('sneakers', { knownWords })[0].fuzzy, false)
        assert.equal(parseQuery('speaker', { knownWords })[0].fuzzy, false)
        assert.equal(parseQuery('sneekers', { knownWords })[0].fuzzy, true)
        assert.equal(termMatches('good speakers', parseQuery('sneakers', { knownWords })[0]), false)
    })

    it('finds the synonym group of a misspelled synonym', () => {
        const alternatives = (query) => parseQuery(query)[0].alternatives.map((alternative) => alternative.text)
        assert.ok(alternatives('earbds').includes('headphones'))
        assert.ok(alternatives('shose').includes('sneakers'))
        assert.ok(alternatives('rucksak').includes('daypack'))
        assert.deepEqual(alternatives('kettel'), ['kettel'])
    })
})
