// Read-only view of a shop, for grading what an agent did. It remembers the starting
// stock and prices, so graders can say "one unit was sold" without hard-coding numbers.
export function createShopInspector(store) {
    const products = store.search()
    const startingQuantity = new Map(products.flatMap((product) => product.variants.map((variant) => [variant.id, variant.quantity])))
    const startingPrice = new Map(products.map((product) => [product.name, product.price_from]))

    function findProduct(name) {
        const product = products.find((candidate) => candidate.name === name)
        if (!product) {
            throw new Error(`No product named "${name}"`)
        }
        return product
    }

    return {
        productId: (name) => findProduct(name).id,
        variantId(productName, label) {
            const variant = findProduct(productName).variants.find((candidate) => candidate.label === label)
            if (!variant) {
                throw new Error(`No variant "${label}" for "${productName}"`)
            }
            return variant.id
        },
        // The newest 20 reviews of a product, as the tools show them.
        reviewsFor: (productName) => store.getReviews(findProduct(productName).id, { limit: 20 }).reviews,
        orders: () => store.getOrders(),
        cart: () => store.getCart(),
        wishlist: () => store.getWishlist(),
        unitsSold: (variantId) => startingQuantity.get(variantId) - store.getVariant(variantId).quantity,
        priceChanged: (productName) => store.getProduct(findProduct(productName).id).price_from !== startingPrice.get(productName),
    }
}
