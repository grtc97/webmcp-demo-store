// Transport-independent commerce operations, backed by the store rules.
// UI navigation and response formatting stay in the adapters
// (src/webmcp/webTools.js for the website, mcp-server/actions.js for MCP).
import { summarizeSearchPage } from '../searchSummary.js'

export function createToolHandlers(store) {
    return {
        search_products: (filters) => summarizeSearchPage(store.searchPage(filters)),
        get_product: ({ product_id }) => store.getProduct(product_id),
        compare_products: ({ product_ids }) => store.compareProducts(product_ids),
        get_reviews: ({ product_id, limit, offset, sort }) => store.getReviews(product_id, { limit, offset, sort }),
        add_review: ({ product_id, ...review }) => store.addReview(product_id, review),
        check_availability: ({ variant_id }) => store.getVariant(variant_id),
        get_wishlist: () => store.getWishlist(),
        add_to_wishlist: ({ variant_id }) => store.addToWishlist(variant_id),
        remove_from_wishlist: ({ variant_id }) => store.removeFromWishlist(variant_id),
        get_cart: () => store.getCart(),
        add_to_cart: ({ variant_id, quantity }) => store.addToCart(variant_id, quantity),
        set_cart_quantity: ({ variant_id, quantity }) => store.setCartQuantity(variant_id, quantity),
        remove_from_cart: ({ variant_id }) => store.removeFromCart(variant_id),
        // The website sends the customer fields flat, with an optional idempotency_key beside them.
        place_order: ({ idempotency_key, ...customer }) => store.placeOrder(customer, { idempotencyKey: idempotency_key }),
        get_orders: () => store.getOrders(),
    }
}
