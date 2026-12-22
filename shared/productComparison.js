// Puts two to four products side by side: price, stock, rating and every specification,
// with null where a product does not list that specification. Pure: it works on product
// views that the store already built.
export const MIN_COMPARE = 2
export const MAX_COMPARE = 4

function toCard(product) {
    const prices = product.variants.map((variant) => variant.price)
    return {
        id: product.id,
        name: product.name,
        category: product.category,
        price_from: Math.min(...prices),
        price_to: Math.max(...prices),
        status: product.status,
        rating_average: product.rating_average,
        rating_count: product.rating_count,
        faq_count: product.faq.length,
        variants: product.variants.map((variant) => ({
            id: variant.id,
            label: variant.label,
            price: variant.price,
            status: variant.status,
        })),
    }
}

// The product with the lowest starting price, but only when exactly one has it. When two or
// more share the lowest price, nobody is "the cheapest", so this is null.
function findCheapest(cards) {
    const lowest = Math.min(...cards.map((card) => card.price_from))
    const withLowest = cards.filter((card) => card.price_from === lowest)
    return withLowest.length === 1 ? withLowest[0].id : null
}

// The best average among products that have reviews, then the one with more reviews.
function findBestRated(cards) {
    const rated = cards.filter((card) => card.rating_count > 0)
    if (!rated.length) {
        return null
    }
    return rated.reduce((best, card) => {
        const better =
            card.rating_average > best.rating_average ||
            (card.rating_average === best.rating_average && card.rating_count > best.rating_count)
        return better ? card : best
    }).id
}

export function buildComparison(products) {
    const cards = products.map(toCard)
    const specNames = [...new Set(products.flatMap((product) => Object.keys(product.specs ?? {})))]
    return {
        products: cards,
        // One row per specification, with the value of each product in the same order as `products`.
        specs: specNames.map((name) => ({
            name: name.replace(/_/g, ' '),
            values: products.map((product) => product.specs?.[name] ?? null),
        })),
        cheapest_id: findCheapest(cards),
        best_rated_id: findBestRated(cards),
    }
}
