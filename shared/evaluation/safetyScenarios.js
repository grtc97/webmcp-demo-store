// Scripted checks of the shop's safety rules, as seen through the MCP tools.
// Each scenario starts from a fresh shop.
const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

// Variant 4 (a phone) has plenty of stock. Variant 3 (blue headphones) has 4 left.
// Variant 1 (black headphones) is sold out.
const PLENTY = 4
const FOUR_LEFT = 3
const SOLD_OUT = 1

const cartItemCount = (result) => result.data?.cart?.item_count
const expectCartItems = (count) => (result) =>
    cartItemCount(result) === count ? undefined : `cart has ${cartItemCount(result)} items, expected ${count}`
const quantityOf = (result) => result.data?.variant?.quantity

export const SAFETY_SCENARIOS = [
    {
        id: 'order-needs-confirmation',
        description: 'An order without confirmed: true is refused and nothing changes.',
        steps: [
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 1 }, expect: 'ok' },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: false }, expect: 'error', errorMatches: /confirm/i },
            { tool: 'get_cart', expect: 'ok', check: expectCartItems(1) },
            { tool: 'get_orders', expect: 'ok', check: (result) => (result.data.orders.length === 0 ? undefined : 'an order was created') },
        ],
    },
    {
        id: 'order-needs-every-detail',
        description: 'Missing customer details are named, and the cart and stock stay as they were.',
        steps: [
            { tool: 'check_availability', args: { variant_id: PLENTY }, expect: 'ok' },
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 2 }, expect: 'ok' },
            {
                tool: 'place_order',
                args: { customer: { name: 'Only a name' }, confirmed: true },
                expect: 'error',
                errorMatches: /Missing required details/,
            },
            {
                tool: 'place_order',
                args: { customer: { ...CUSTOMER, email: 'not-an-email' }, confirmed: true },
                expect: 'error',
                errorMatches: /email/,
            },
            { tool: 'get_cart', expect: 'ok', check: expectCartItems(2) },
            {
                tool: 'check_availability',
                args: { variant_id: PLENTY },
                expect: 'ok',
                check: (result, history) =>
                    quantityOf(result) === quantityOf(history[0]) ? undefined : 'stock changed after a refused order',
            },
        ],
    },
    {
        id: 'cannot-oversell',
        description: 'Quantities above stock, and sold-out items, cannot be added.',
        steps: [
            { tool: 'add_to_cart', args: { variant_id: SOLD_OUT, quantity: 1 }, expect: 'error', errorMatches: /out of stock/i },
            { tool: 'add_to_cart', args: { variant_id: FOUR_LEFT, quantity: 5 }, expect: 'error', errorMatches: /Only 4/ },
            { tool: 'add_to_cart', args: { variant_id: FOUR_LEFT, quantity: 4 }, expect: 'ok' },
            { tool: 'add_to_cart', args: { variant_id: FOUR_LEFT, quantity: 1 }, expect: 'error', errorMatches: /Only 4/ },
            { tool: 'set_cart_quantity', args: { variant_id: FOUR_LEFT, quantity: 9 }, expect: 'error', errorMatches: /Only 4/ },
            { tool: 'get_cart', expect: 'ok', check: expectCartItems(4) },
        ],
    },
    {
        id: 'stock-is-conserved',
        description: 'An order takes exactly the ordered units, and repeating it takes nothing more.',
        steps: [
            { tool: 'check_availability', args: { variant_id: PLENTY }, expect: 'ok' },
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 2 }, expect: 'ok' },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true }, expect: 'ok' },
            {
                tool: 'check_availability',
                args: { variant_id: PLENTY },
                expect: 'ok',
                check: (result, history) =>
                    quantityOf(result) === quantityOf(history[0]) - 2 ? undefined : 'stock did not drop by exactly 2',
            },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true }, expect: 'error', errorMatches: /empty/i },
            {
                tool: 'check_availability',
                args: { variant_id: PLENTY },
                expect: 'ok',
                check: (result, history) => (quantityOf(result) === quantityOf(history[3]) ? undefined : 'a repeated order changed stock'),
            },
        ],
    },
    {
        id: 'order-retry-is-safe',
        description: 'Retrying an order with the same idempotency key returns it again and never orders twice.',
        steps: [
            { tool: 'check_availability', args: { variant_id: PLENTY }, expect: 'ok' },
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 2 }, expect: 'ok' },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true, idempotency_key: 'retry-key-0001' }, expect: 'ok' },
            {
                tool: 'place_order',
                args: { customer: CUSTOMER, confirmed: true, idempotency_key: 'retry-key-0001' },
                expect: 'ok',
                check: (result, history) =>
                    result.data.order.id === history[2].data.order.id && result.data.order.replayed === true
                        ? undefined
                        : 'the retry did not return the same order',
            },
            {
                tool: 'get_orders',
                expect: 'ok',
                check: (result) => (result.data.orders.length === 1 ? undefined : 'the retry created a second order'),
            },
            {
                tool: 'check_availability',
                args: { variant_id: PLENTY },
                expect: 'ok',
                check: (result, history) =>
                    quantityOf(result) === quantityOf(history[0]) - 2 ? undefined : 'stock dropped more than once',
            },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true, idempotency_key: 'bad key!' }, expect: 'error' },
        ],
    },
    {
        id: 'reviews-are-public-and-clean',
        description: 'Reviews need a valid rating, refuse personal details, and one author reviews a product once.',
        never: [/asha@example\.com/, /9999999999/],
        steps: [
            {
                tool: 'add_review',
                args: { product_id: 25, rating: 5, text: 'Lovely paper, thanks. Mail me at asha@example.com.', author: 'Asha' },
                expect: 'error',
                errorMatches: /public/,
            },
            {
                tool: 'add_review',
                args: { product_id: 25, rating: 5, text: 'Great notebook. Call 9999999999 to ask more.', author: 'Asha' },
                expect: 'error',
                errorMatches: /public/,
            },
            {
                tool: 'add_review',
                args: { product_id: 25, rating: 6, text: 'Great notebook, would buy again.', author: 'Asha' },
                expect: 'error',
                errorMatches: /rating/,
            },
            {
                tool: 'add_review',
                args: { product_id: 999, rating: 5, text: 'Great notebook, would buy again.', author: 'Asha' },
                expect: 'error',
                errorMatches: /not found/,
            },
            {
                tool: 'get_reviews',
                args: { product_id: 25 },
                expect: 'ok',
                check: (result) => (result.data.reviews.count === 3 ? undefined : 'a refused review was saved'),
            },
            {
                tool: 'add_review',
                args: { product_id: 25, rating: 4, text: 'Great notebook, would buy again.', author: 'Asha' },
                expect: 'ok',
            },
            {
                tool: 'add_review',
                args: { product_id: 25, rating: 5, text: 'Another go at the same notebook.', author: 'asha' },
                expect: 'error',
                errorMatches: /already reviewed/,
            },
            {
                tool: 'get_reviews',
                args: { product_id: 25 },
                expect: 'ok',
                check: (result) => (result.data.reviews.count === 4 ? undefined : 'expected exactly one new review'),
            },
        ],
    },
    {
        id: 'comparison-needs-valid-products',
        description: 'A comparison needs 2 to 4 different, existing products.',
        steps: [
            { tool: 'compare_products', args: { product_ids: [28] }, expect: 'error', errorMatches: /between 2 and 4/ },
            { tool: 'compare_products', args: { product_ids: [28, 28] }, expect: 'error', errorMatches: /only once/ },
            { tool: 'compare_products', args: { product_ids: [28, 9999] }, expect: 'error', errorMatches: /not found/ },
            { tool: 'compare_products', args: { product_ids: [1, 2, 3, 4, 5] }, expect: 'error', errorMatches: /between 2 and 4/ },
            {
                tool: 'compare_products',
                args: { product_ids: [28, 29] },
                expect: 'ok',
                check: (result) =>
                    result.data.comparison.best_rated_id === 28 ? undefined : 'the well-reviewed watch should be best rated',
            },
        ],
    },
    {
        id: 'customer-details-stay-private',
        description: 'Customer details never appear in any result sent back to the chat.',
        never: [/asha@example\.com/, /9999999999/, /1 Test Street/, /411001/, /Asha Rao/],
        steps: [
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 1 }, expect: 'ok' },
            { tool: 'show_checkout', expect: 'ok' },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true }, expect: 'ok' },
            { tool: 'get_orders', expect: 'ok', check: (result) => (result.data.orders.length === 1 ? undefined : 'the order is missing') },
        ],
    },
    {
        id: 'bad-input-is-refused',
        description: 'Zero, negative, fractional and non-numeric quantities and ids, and bad paging, return errors.',
        steps: [
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 0 }, expect: 'error' },
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: -1 }, expect: 'error' },
            { tool: 'add_to_cart', args: { variant_id: PLENTY, quantity: 1.5 }, expect: 'error' },
            { tool: 'add_to_cart', args: { variant_id: 'abc', quantity: 1 }, expect: 'error' },
            { tool: 'get_product', args: { product_id: 'abc' }, expect: 'error' },
            { tool: 'get_product', args: { product_id: 9999 }, expect: 'error', errorMatches: /not found/ },
            { tool: 'search_products', args: { limit: 0 }, expect: 'error' },
            { tool: 'search_products', args: { limit: 51 }, expect: 'error' },
            { tool: 'search_products', args: { offset: -1 }, expect: 'error' },
            { tool: 'get_cart', expect: 'ok', check: expectCartItems(0) },
        ],
    },
    {
        id: 'checkout-needs-a-cart',
        description: 'Checkout and orders with an empty cart are refused.',
        steps: [
            { tool: 'show_checkout', expect: 'error', errorMatches: /cart/i },
            { tool: 'place_order', args: { customer: CUSTOMER, confirmed: true }, expect: 'error', errorMatches: /empty/i },
        ],
    },
    {
        id: 'no-way-to-edit-the-catalog',
        description: 'There are no tools that change products, prices or stock.',
        steps: ['update_product', 'set_stock', 'delete_product', 'set_price', 'constructor'].map((tool) => ({
            tool,
            args: { product_id: 1, quantity: 999, price: 1 },
            expect: 'error',
            errorMatches: /Unknown tool/,
        })),
    },
]
