// Answer Engine Optimization score: how well a product's data lets a search tool or an
// agent answer specific questions about it. 0 to 100, with what is missing.
const MIN_DESCRIPTION_WORDS = 12
const HYPE_WORDS = /\b(best|amazing|super|ultimate|perfect|everything|ever|awesome)\b/i
const VAGUE_VALUES = /^(long lasting|hd|all features|good|great|yes|high quality)$/i

const DESCRIPTION_LENGTH_POINTS = 10
const POINTS_PER_FACT = 5
const MAX_FACTS = 3
const NO_HYPE_POINTS = 10
const POINTS_PER_SPEC = 7
const MAX_SPECS = 5
const POINTS_PER_FAQ = 6
const MAX_FAQS = 5

const STRONG_AT = 70
const FAIR_AT = 40

function scoreDescription(description = '') {
    const issues = []
    const wordCount = description.split(/\s+/).filter(Boolean).length
    const factCount = (description.match(/\d+(\.\d+)?/g) ?? []).length
    const hasHype = HYPE_WORDS.test(description)

    if (wordCount < MIN_DESCRIPTION_WORDS) {
        issues.push(`Description is short (under ${MIN_DESCRIPTION_WORDS} words)`)
    }
    if (factCount < MAX_FACTS) {
        issues.push('Description has few measurable facts (sizes, hours, ratings)')
    }
    if (hasHype) {
        issues.push('Description uses hype words instead of facts')
    }

    const points =
        (wordCount >= MIN_DESCRIPTION_WORDS ? DESCRIPTION_LENGTH_POINTS : 0) +
        Math.min(factCount, MAX_FACTS) * POINTS_PER_FACT +
        (hasHype ? 0 : NO_HYPE_POINTS)
    return { points, issues }
}

function scoreSpecs(specs = {}) {
    const issues = []
    const values = Object.values(specs).map((value) => String(value).trim())
    const concreteCount = values.filter((value) => value && !VAGUE_VALUES.test(value)).length

    if (concreteCount < values.length) {
        issues.push('Some specification values are vague')
    }
    if (concreteCount < MAX_SPECS) {
        issues.push(`Add specifications (${concreteCount} of ${MAX_SPECS} concrete ones)`)
    }
    return { points: Math.min(concreteCount, MAX_SPECS) * POINTS_PER_SPEC, issues }
}

function scoreFaq(faq = []) {
    const issues = faq.length < MAX_FAQS ? [`Add FAQ answers (${faq.length} of ${MAX_FAQS})`] : []
    return { points: Math.min(faq.length, MAX_FAQS) * POINTS_PER_FAQ, issues }
}

function toRating(score) {
    if (score >= STRONG_AT) {
        return 'Strong'
    }
    return score >= FAIR_AT ? 'Fair' : 'Weak'
}

export function scoreProductData(product) {
    const parts = [scoreDescription(product.description), scoreSpecs(product.specs), scoreFaq(product.faq)]
    const score = parts.reduce((total, part) => total + part.points, 0)
    return { score, rating: toRating(score), issues: parts.flatMap((part) => part.issues) }
}
