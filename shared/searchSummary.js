// The short form of a product used in search results sent to agents. Specs, FAQ,
// description and exact quantities are left out: get_product and check_availability
// return them when an agent needs them. Image stays because the MCP App draws cards.
export function summarizeProduct(product) {
    return {
        id: product.id,
        name: product.name,
        category: product.category,
        image: product.image,
        price_from: product.price_from,
        status: product.status,
        rating_average: product.rating_average,
        rating_count: product.rating_count,
        variants: product.variants.map((variant) => ({
            id: variant.id,
            label: variant.label,
            price: variant.price,
            status: variant.status,
        })),
    }
}

export function summarizeSearchPage({ products, ...page }) {
    return { products: products.map(summarizeProduct), ...page }
}
