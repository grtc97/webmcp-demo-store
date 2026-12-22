// Discoverability: can a shopper find each product by asking about something that matters
// for that kind of product? For each product we ask the questions a shopper would ask in
// its category ("battery", "fabric", "pages") and check that search returns the product.
// A product whose data never mentions the attribute cannot be found that way, which is
// what the AEO score tries to predict. The report compares the two.
import { scoreProductData } from '../aeoScore.js'

// What shoppers typically ask about, by category. One search word or phrase per attribute.
// Chosen to apply to most products in the category, not to every one of them.
export const ATTRIBUTES_BY_CATEGORY = {
    'Tech & Gadgets': ['warranty', 'battery', 'compatibility', 'water'],
    Apparel: ['fabric', 'fit', 'wash', 'size'],
    'Home & Living': ['material', 'power', 'warranty', 'size'],
    'Personal Care': ['skin', 'ingredients', 'size'],
    'Sports & Outdoors': ['weight', 'material', 'size'],
    Reading: ['pages', 'format', 'author'],
    'Toys & Play': ['age', 'pieces', 'safe'],
    'Pantry Foods': ['organic', 'pack', 'weight', 'vegan'],
    'Office & Stationery': ['size', 'pages', 'ink', 'material'],
}

const FIRST_PAGE_SIZE = 10

// Plain Pearson correlation of two lists of numbers. 0 when either list does not vary.
export function pearson(xs, ys) {
    const count = xs.length
    if (count === 0) {
        return 0
    }
    const mean = (values) => values.reduce((sum, value) => sum + value, 0) / count
    const meanX = mean(xs)
    const meanY = mean(ys)
    let covariance = 0
    let varianceX = 0
    let varianceY = 0
    for (let index = 0; index < count; index++) {
        covariance += (xs[index] - meanX) * (ys[index] - meanY)
        varianceX += (xs[index] - meanX) ** 2
        varianceY += (ys[index] - meanY) ** 2
    }
    return varianceX && varianceY ? covariance / Math.sqrt(varianceX * varianceY) : 0
}

// Asks each question of the product's category and notes which ones return the product.
export function scoreProductDiscoverability(store, product) {
    const attributes = ATTRIBUTES_BY_CATEGORY[product.category] ?? []
    const found = []
    const missing = []
    for (const attribute of attributes) {
        const firstPage = store.search({ category: product.category, query: attribute }).slice(0, FIRST_PAGE_SIZE)
        ;(firstPage.some((match) => match.id === product.id) ? found : missing).push(attribute)
    }
    const rate = attributes.length ? found.length / attributes.length : 0
    return {
        id: product.id,
        name: product.name,
        category: product.category,
        aeoScore: scoreProductData(product).score,
        asked: attributes.length,
        found: found.length,
        rate,
        missing,
    }
}

export function evaluateDiscoverability(store) {
    const rows = store.search().map((product) => scoreProductDiscoverability(store, product))
    const asked = rows.reduce((sum, row) => sum + row.asked, 0)
    const found = rows.reduce((sum, row) => sum + row.found, 0)
    return {
        rows,
        overallRate: asked ? found / asked : 0,
        correlation: pearson(
            rows.map((row) => row.aeoScore),
            rows.map((row) => row.rate),
        ),
    }
}

export function formatDiscoverabilityReport(report) {
    const percent = (value) => `${Math.round(value * 100)}%`
    const lines = [...report.rows]
        .sort((first, second) => first.rate - second.rate || first.aeoScore - second.aeoScore)
        .map(
            (row) =>
                `${percent(row.rate).padStart(4)}  AEO ${String(row.aeoScore).padStart(3)}  ${row.name.slice(0, 38).padEnd(38)}  missing: ${row.missing.join(', ') || '-'}`,
        )
    lines.push(
        `products ${report.rows.length} | questions found ${percent(report.overallRate)} | correlation with AEO score ${report.correlation.toFixed(2)}`,
    )
    return lines.join('\n')
}
