import { containsFuzzyWord, containsWholeWord } from './searchMatching.js'

// Orders search matches by where the query terms were found. It never decides what
// matches: the store filters first, this only sorts.

// A hit in the name says more about a product than a hit in its FAQ.
const FIELD_WEIGHTS = { name: 10, category: 5, variants: 3, specs: 2, description: 2, faq: 1 }
// A word found inside another word ("phone" in "headphones") counts for less.
const PARTIAL_MATCH_FACTOR = 0.3
// A word that matched only as a typo counts for the least, so exact matches always come first.
const TYPO_MATCH_FACTOR = 0.1

function getFieldTexts(product) {
    return {
        name: product.name,
        category: product.category,
        variants: product.variants.map((variant) => `${variant.label} ${variant.sku}`).join(' '),
        specs: Object.entries(product.specs ?? {})
            .flat()
            .join(' '),
        description: product.description,
        faq: (product.faq ?? []).map((entry) => `${entry.question} ${entry.answer}`).join(' '),
    }
}

// 1 for a whole word or phrase (or its plural), a fraction for part of a word, 0 for no match.
// A synonym only counts as a whole word, as in the search filter.
function matchStrength(text, alternative) {
    const lowerText = text.toLowerCase()
    if (containsWholeWord(lowerText, alternative.text)) {
        return 1
    }
    return !alternative.wholeWordOnly && lowerText.includes(alternative.text) ? PARTIAL_MATCH_FACTOR : 0
}

// How well one term matches the product: its best alternative in its best field.
function scoreTerm(fieldTexts, term) {
    const scores = term.alternatives.flatMap((alternative) =>
        Object.entries(FIELD_WEIGHTS).map(([field, weight]) => weight * alternative.factor * matchStrength(fieldTexts[field], alternative)),
    )
    const best = Math.max(0, ...scores)
    if (best > 0 || !term.fuzzy) {
        return best
    }
    // Only a typo matched: score the fields that hold a word close to the typed one.
    const typoScores = Object.entries(FIELD_WEIGHTS).map(([field, weight]) =>
        containsFuzzyWord(fieldTexts[field].toLowerCase(), term.word) ? weight * TYPO_MATCH_FACTOR : 0,
    )
    return Math.max(0, ...typoScores)
}

// Each term counts once, in its strongest field, so repeating a word does not help.
export function scoreProduct(product, terms) {
    const fieldTexts = getFieldTexts(product)
    return terms.reduce((total, term) => total + scoreTerm(fieldTexts, term), 0)
}

// Best first. Equal scores keep their catalog order.
export function sortByRelevance(products, terms) {
    if (!terms.length) {
        return products
    }
    return products
        .map((product) => ({ product, score: scoreProduct(product, terms) }))
        .sort((first, second) => second.score - first.score)
        .map((entry) => entry.product)
}
