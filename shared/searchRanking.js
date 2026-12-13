// Orders search matches by where the query words were found. It never decides what
// matches: the store filters first, this only sorts.

// A hit in the name says more about a product than a hit in its FAQ.
const FIELD_WEIGHTS = { name: 10, category: 5, variants: 3, specs: 2, description: 2, faq: 1 }
// A word found inside another word ("phone" in "headphones") counts for less.
const PARTIAL_MATCH_FACTOR = 0.3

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

// 1 for a whole word (or its plural), a fraction for part of a word, 0 for no match.
function matchStrength(text, token) {
    const lowerText = text.toLowerCase()
    if (!lowerText.includes(token)) {
        return 0
    }
    const words = lowerText.split(/[^a-z0-9]+/)
    const isWholeWord = words.some((word) => word === token || word === `${token}s` || word === `${token}es`)
    return isWholeWord ? 1 : PARTIAL_MATCH_FACTOR
}

// Each query word counts once, in its strongest field, so repeating a word does not help.
export function scoreProduct(product, queryTokens) {
    const fieldTexts = getFieldTexts(product)
    return queryTokens.reduce((total, token) => {
        const fieldScores = Object.entries(FIELD_WEIGHTS).map(([field, weight]) => weight * matchStrength(fieldTexts[field], token))
        return total + Math.max(...fieldScores)
    }, 0)
}

// Best first. Equal scores keep their catalog order.
export function sortByRelevance(products, queryTokens) {
    if (!queryTokens.length) {
        return products
    }
    return products
        .map((product) => ({ product, score: scoreProduct(product, queryTokens) }))
        .sort((first, second) => second.score - first.score)
        .map((entry) => entry.product)
}
