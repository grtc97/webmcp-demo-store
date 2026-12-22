import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import { DEFAULT_SEARCH_LIMIT, LOW_STOCK_AT, MAX_SEARCH_LIMIT, createStore } from './store.js'

const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}

function createMemoryStorage() {
    const memory = new Map()
    return { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
}

describe('store', () => {
    let store

    beforeEach(() => {
        store = createStore(createMemoryStorage())
    })

    describe('search', () => {
        it('returns every product when no filter is given', () => {
            assert.equal(store.search().length, 29)
        })

        it('matches every query word case-insensitively', () => {
            const names = store.search({ query: 'WIRELESS headphones' }).map((product) => product.name)
            assert.deepEqual(names, ['Wireless ANC Over-Ear Headphones'])
        })

        it('finds products through FAQ text, not just the name', () => {
            const names = store.search({ query: 'swimming' }).map((product) => product.name)
            assert.ok(names.includes('Pulse 3 Smartwatch with AMOLED Screen'))
        })

        it('filters by category ignoring case', () => {
            const products = store.search({ category: 'apparel' })
            assert.ok(products.length > 0)
            assert.ok(products.every((product) => product.category === 'Apparel'))
        })

        it('sorts by price in both directions', () => {
            const ascending = store.search({ sort: 'price_asc' }).map((product) => product.price_from)
            const descending = store.search({ sort: 'price_desc' }).map((product) => product.price_from)
            assert.deepEqual(
                ascending,
                [...ascending].sort((a, b) => a - b),
            )
            assert.deepEqual(
                descending,
                [...descending].sort((a, b) => b - a),
            )
        })

        it('lists the Office & Stationery category with its products', () => {
            assert.ok(store.categories().includes('Office & Stationery'))
            const names = store.search({ category: 'office & stationery' }).map((product) => product.name)
            assert.deepEqual(names, ['Hardcover Ruled Notebook A5', 'Gel Pen Set 12 Colours', 'Wooden Pen and Pencil Holder'])
        })

        it('needs one variant to satisfy both price bounds', () => {
            const names = store.search({ min_price: 250, max_price: 300 }).map((product) => product.name)
            assert.ok(names.includes('Hardcover Ruled Notebook A5'))
            assert.ok(names.includes('Salted Roasted Almonds'))
            assert.ok(!names.includes('Gel Pen Set 12 Colours'))
        })

        it('needs one variant to meet the stock status and the price range together', () => {
            // Black headphones (sold out) cost 7,499; the Blue ones (4 left) cost 7,999.
            const inStock = store.search({ query: 'headphones', status: 'in_stock' })
            assert.equal(inStock.length, 0)
            const lowStock = store.search({ query: 'headphones', status: 'low_stock', max_price: 7500 })
            assert.equal(lowStock.length, 0)
            const lowStockInRange = store.search({ query: 'headphones', status: 'low_stock', min_price: 7900, max_price: 8100 })
            assert.equal(lowStockInRange.length, 1)
            const soldOutInRange = store.search({ query: 'headphones', status: 'out_of_stock', max_price: 7500 })
            assert.equal(soldOutInRange.length, 1)
        })

        it('finds products through synonyms, plurals and filler words', () => {
            const names = (query) => store.search({ query }).map((product) => product.name)
            assert.deepEqual(names('earphones'), ['Wireless ANC Over-Ear Headphones'])
            assert.equal(names('shoes for running')[0], 'Daily Running Sneakers')
            assert.equal(names('shoe')[0], 'Daily Running Sneakers')
            assert.equal(names('rucksack')[0], 'Daypack 25L')
            assert.equal(names('does it work with an iphone?')[0], 'Pulse 3 Smartwatch with AMOLED Screen')
        })

        it('ranks a smartphone above headphones for "phone"', () => {
            assert.equal(store.search({ query: 'phone' })[0].name, 'Nova Smartphone 128GB')
        })

        it('does not let a synonym match inside another word', () => {
            assert.deepEqual(
                store.search({ query: 'tshirt' }).map((product) => product.name),
                ['Everyday Cotton Tee'],
            )
        })

        it('keeps the demo watches apart: only the well-described one answers specific questions', () => {
            for (const query of ['gps', 'swimming', 'does it work with an iphone?', 'watch iphone']) {
                const names = store.search({ query }).map((product) => product.name)
                assert.ok(names.includes('Pulse 3 Smartwatch with AMOLED Screen'), query)
                assert.ok(!names.includes('Smart Watch Ultra Max Plus'), query)
            }
        })

        it('finds products despite typos, without changing results for correctly spelled words', () => {
            const names = (query) => store.search({ query }).map((product) => product.name)
            assert.deepEqual(names('hedphones'), ['Wireless ANC Over-Ear Headphones'])
            assert.equal(names('sneekers')[0], 'Daily Running Sneakers')
            assert.equal(names('kettel')[0], 'Stainless Electric Kettle 1.5L')
            assert.equal(names('shose for runing')[0], 'Daily Running Sneakers')
            assert.equal(names('earbds')[0], 'Wireless ANC Over-Ear Headphones')
            assert.deepEqual(names('sneakers'), ['Daily Running Sneakers'])
            assert.deepEqual(names('zzzzzz'), [])
        })

        it('keeps the demo watches apart even with typos in the question', () => {
            for (const query of ['smartwach gps', 'swiming', 'does it work with an iphon?']) {
                const names = store.search({ query }).map((product) => product.name)
                assert.ok(names.includes('Pulse 3 Smartwatch with AMOLED Screen'), query)
                assert.ok(!names.includes('Smart Watch Ultra Max Plus'), query)
            }
        })

        it('returns nothing for a query that matches no product', () => {
            assert.deepEqual(store.search({ query: 'zzzz-no-such-thing' }), [])
        })
    })

    describe('searchPage', () => {
        it('returns the first 10 products by default with paging info', () => {
            const page = store.searchPage()
            assert.equal(DEFAULT_SEARCH_LIMIT, 10)
            assert.equal(page.products.length, 10)
            assert.deepEqual([page.total, page.offset, page.limit, page.has_more], [29, 0, 10, true])
        })

        it('walks through every product exactly once with offset', () => {
            const ids = []
            let offset = 0
            for (let guard = 0; guard < 10; guard++) {
                const page = store.searchPage({ offset })
                ids.push(...page.products.map((product) => product.id))
                if (!page.has_more) {
                    break
                }
                offset += page.limit
            }
            assert.deepEqual(
                ids,
                store.search().map((product) => product.id),
            )
        })

        it('reports has_more false on the last page and an empty page past the end', () => {
            assert.equal(store.searchPage({ offset: 20 }).has_more, false)
            assert.equal(store.searchPage({ offset: 20 }).products.length, 9)
            const beyond = store.searchPage({ offset: 100 })
            assert.deepEqual([beyond.products.length, beyond.total, beyond.has_more], [0, 29, false])
        })

        it('applies filters before paging', () => {
            const page = store.searchPage({ category: 'Apparel', limit: 2 })
            assert.equal(page.total, 5)
            assert.equal(page.products.length, 2)
            assert.equal(page.has_more, true)
        })

        it('accepts the maximum limit and rejects values outside the range', () => {
            assert.equal(MAX_SEARCH_LIMIT, 50)
            assert.equal(store.searchPage({ limit: 50 }).products.length, 29)
            assert.throws(() => store.searchPage({ limit: 0 }), /limit must be between 1 and 50/)
            assert.throws(() => store.searchPage({ limit: 51 }), /limit must be between 1 and 50/)
            assert.throws(() => store.searchPage({ offset: -1 }), /offset must be 0 or more/)
            assert.throws(() => store.searchPage({ limit: 'many' }), /limit must be an integer/)
        })

        it('treats empty strings from forms as not set', () => {
            const page = store.searchPage({ limit: '', offset: '', query: '' })
            assert.deepEqual([page.limit, page.offset], [10, 0])
        })
    })

    describe('stock status', () => {
        it('derives status from quantity using LOW_STOCK_AT', () => {
            assert.equal(LOW_STOCK_AT, 5)
            const variants = store.getProduct(1).variants
            assert.equal(variants[0].status, 'out_of_stock')
            assert.equal(variants[2].quantity, 4)
            assert.equal(variants[2].status, 'low_stock')
            assert.equal(store.getProduct(2).variants[0].status, 'in_stock')
        })
    })

    describe('seed data', () => {
        it('has 29 products with sequential ids and unique SKUs', () => {
            const products = store.search()
            assert.deepEqual(
                products.map((product) => product.id),
                Array.from({ length: 29 }, (_, index) => index + 1),
            )
            const variants = products.flatMap((product) => product.variants)
            assert.equal(new Set(variants.map((variant) => variant.sku)).size, variants.length)
            assert.deepEqual(
                variants.map((variant) => variant.id),
                Array.from({ length: variants.length }, (_, index) => index + 1),
            )
        })

        it('gives both demo smartwatches the same price and stock', () => {
            const [pulse, ultra] = [store.getProduct(28), store.getProduct(29)]
            assert.deepEqual(
                pulse.variants.map(({ price, quantity }) => [price, quantity]),
                ultra.variants.map(({ price, quantity }) => [price, quantity]),
            )
        })
    })

    describe('lookups', () => {
        it('throws a readable error for unknown ids', () => {
            assert.throws(() => store.getProduct(999), /Product 999 not found/)
            assert.throws(() => store.getVariant(9999), /Variant 9999 not found/)
        })

        it('rejects ids that are not integers', () => {
            assert.throws(() => store.getProduct('abc'), /product_id must be an integer/)
        })
    })

    describe('wishlist', () => {
        it('adds a variant once and removes it again', () => {
            store.addToWishlist(3)
            const { wishlist_size } = store.addToWishlist(3)
            assert.equal(wishlist_size, 1)
            assert.equal(store.getWishlist()[0].wishlisted, true)
            assert.equal(store.removeFromWishlist(3).wishlist_size, 0)
        })
    })

    describe('cart', () => {
        it('adds, updates and removes lines and keeps totals right', () => {
            store.addToCart(4, 2)
            store.setCartQuantity(4, 3)
            const cart = store.getCart()
            assert.equal(cart.item_count, 3)
            assert.equal(cart.total, cart.items[0].price * 3)
            assert.equal(store.setCartQuantity(4, 0).items.length, 0)
        })

        it('refuses out-of-stock variants and quantities above stock', () => {
            assert.throws(() => store.addToCart(1, 1), /out of stock/)
            assert.throws(() => store.addToCart(3, 5), /Only 4 units/)
            store.addToCart(3, 4)
            assert.throws(() => store.addToCart(3, 1), /Only 4 units/)
        })

        it('rejects quantities outside 1-1000', () => {
            assert.throws(() => store.addToCart(4, 0), /between 1 and 1000/)
            assert.throws(() => store.addToCart(4, 1001), /between 1 and 1000/)
        })
    })

    describe('placeOrder', () => {
        it('creates an order, reduces stock and empties the cart', () => {
            const stockBefore = store.getVariant(4).quantity
            store.addToCart(4, 2)
            const order = store.placeOrder(CUSTOMER)
            assert.match(order.id, /^ORD-[A-Z0-9]{6}$/)
            assert.equal(order.items.length, 1)
            assert.equal(store.getVariant(4).quantity, stockBefore - 2)
            assert.equal(store.getCart().items.length, 0)
            assert.equal(store.getOrders()[0].id, order.id)
        })

        it('lists missing customer details', () => {
            store.addToCart(4, 1)
            assert.throws(
                () => store.placeOrder({ name: 'Only a name' }),
                /Missing required details: email, phone, address, city, postal_code/,
            )
        })

        it('rejects bad email, bad phone and an empty cart', () => {
            assert.throws(() => store.placeOrder(CUSTOMER), /Cart is empty/)
            store.addToCart(4, 1)
            assert.throws(() => store.placeOrder({ ...CUSTOMER, email: 'bad' }), /email looks invalid/)
            assert.throws(() => store.placeOrder({ ...CUSTOMER, phone: '12' }), /phone looks invalid/)
        })
    })

    describe('placeOrder with an idempotency key', () => {
        const KEY = 'order-key-0001'

        it('returns the same order when the request is repeated, and orders only once', () => {
            const stockBefore = store.getVariant(4).quantity
            store.addToCart(4, 2)
            const first = store.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            const again = store.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            assert.equal(first.replayed, undefined)
            assert.deepEqual([again.id, again.replayed], [first.id, true])
            assert.equal(store.getOrders().length, 1)
            assert.equal(store.getVariant(4).quantity, stockBefore - 2)
        })

        it('does not touch a new cart when the old order is replayed', () => {
            store.addToCart(4, 1)
            store.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            store.addToCart(4, 1)
            store.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            assert.equal(store.getCart().item_count, 1)
        })

        it('treats a different key, or no key, as a new order', () => {
            store.addToCart(4, 1)
            const first = store.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            store.addToCart(4, 1)
            const second = store.placeOrder(CUSTOMER, { idempotencyKey: 'order-key-0002' })
            store.addToCart(4, 1)
            const third = store.placeOrder(CUSTOMER)
            assert.equal(new Set([first.id, second.id, third.id]).size, 3)
        })

        it('refuses a key that is too short or has odd characters, and keeps old behaviour without one', () => {
            store.addToCart(4, 1)
            assert.throws(() => store.placeOrder(CUSTOMER, { idempotencyKey: 'short' }), /idempotency_key must be/)
            assert.throws(() => store.placeOrder(CUSTOMER, { idempotencyKey: 'has spaces in it!' }), /idempotency_key must be/)
            store.placeOrder(CUSTOMER)
            assert.throws(() => store.placeOrder(CUSTOMER), /Cart is empty/)
        })

        it('is remembered by shops that share storage and by shops saved before keys existed', () => {
            const storage = createMemoryStorage()
            const first = createStore(storage)
            first.addToCart(4, 1)
            const order = first.placeOrder(CUSTOMER, { idempotencyKey: KEY })
            assert.equal(createStore(storage).placeOrder(CUSTOMER, { idempotencyKey: KEY }).id, order.id)

            const oldState = JSON.parse(storage.getItem('shopchrem:v2'))
            delete oldState.order_keys
            storage.setItem('shopchrem:v2', JSON.stringify(oldState))
            const old = createStore(storage)
            old.addToCart(4, 1)
            assert.equal(old.placeOrder(CUSTOMER, { idempotencyKey: KEY }).replayed, undefined)
        })
    })

    describe('reviews', () => {
        const REVIEW = { rating: 5, title: 'Great', text: 'Works well and arrived quickly.', author: 'Asha' }

        it('has sample reviews, with a rating summary on every product', () => {
            const reviewed = store.getProduct(28)
            assert.deepEqual([reviewed.rating_average, reviewed.rating_count], [4.3, 3])
            const unreviewed = store.getProduct(3)
            assert.deepEqual([unreviewed.rating_average, unreviewed.rating_count], [null, 0])
        })

        it('lists reviews newest first with the rating distribution, and pages through them', () => {
            const first = store.getReviews(4, { limit: 2 })
            assert.deepEqual([first.count, first.average, first.reviews.length, first.has_more], [4, 4.3, 2, true])
            assert.deepEqual(first.distribution, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 })
            assert.ok(first.reviews[0].created_at > first.reviews[1].created_at)
            const rest = store.getReviews(4, { limit: 2, offset: 2 })
            assert.equal(rest.has_more, false)
            const ids = [...first.reviews, ...rest.reviews].map((review) => review.id)
            assert.equal(new Set(ids).size, 4)
        })

        it('sorts by highest or lowest rating', () => {
            assert.equal(store.getReviews(4, { sort: 'highest' }).reviews[0].rating, 5)
            assert.equal(store.getReviews(4, { sort: 'lowest' }).reviews[0].rating, 3)
        })

        it('gives a product with no reviews an empty list', () => {
            assert.deepEqual(store.getReviews(3), {
                product_id: 3,
                product_name: store.getProduct(3).name,
                average: null,
                count: 0,
                distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
                reviews: [],
                offset: 0,
                limit: 5,
                has_more: false,
            })
        })

        it('refuses unknown products, bad paging and a bad sort', () => {
            assert.throws(() => store.getReviews(999), /Product 999 not found/)
            assert.throws(() => store.getReviews(4, { limit: 0 }), /limit must be between 1 and 20/)
            assert.throws(() => store.getReviews(4, { limit: 21 }), /limit must be between 1 and 20/)
            assert.throws(() => store.getReviews(4, { offset: -1 }), /offset must be 0 or more/)
            assert.throws(() => store.getReviews(4, { sort: 'funniest' }), /sort must be one of/)
        })

        it('adds a review that shows in the list and moves the average', () => {
            const added = store.addReview(3, REVIEW)
            assert.deepEqual([added.ok, added.rating_average, added.rating_count], [true, 5, 1])
            assert.match(added.review.id, /^REV-[A-Z0-9]{6}$/)
            assert.equal(store.getReviews(3).reviews[0].author, 'Asha')
            assert.equal(store.getProduct(3).rating_count, 1)
        })

        it('marks a review as a verified purchase only when this shop has an order for the product', () => {
            assert.equal(store.addReview(3, REVIEW).review.verified_purchase, false)
            store.addToCart(4, 1)
            store.placeOrder(CUSTOMER)
            const ordered = store.addReview(2, { ...REVIEW, author: 'Buyer' })
            assert.equal(ordered.review.verified_purchase, true)
        })

        it('refuses a second review by the same author, ignoring capital letters', () => {
            store.addReview(3, REVIEW)
            assert.throws(() => store.addReview(3, { ...REVIEW, author: 'ASHA' }), /already reviewed/)
            assert.doesNotThrow(() => store.addReview(5, REVIEW))
        })

        it('refuses invalid reviews and personal details, and keeps the shop unchanged', () => {
            assert.throws(() => store.addReview(3, { ...REVIEW, rating: 9 }), /rating must be/)
            assert.throws(() => store.addReview(3, { ...REVIEW, text: 'Mail me at asha@example.com please' }), /Reviews are public/)
            assert.throws(() => store.addReview(999, REVIEW), /Product 999 not found/)
            assert.equal(store.getReviews(3).count, 0)
        })

        it('stops at 200 reviews per product', () => {
            for (let index = 0; index < 200; index++) {
                store.addReview(3, { ...REVIEW, author: `Reviewer ${index}` })
            }
            assert.throws(() => store.addReview(3, { ...REVIEW, author: 'One more' }), /already has 200 reviews/)
        })

        it('is kept with the shop, restored for shops saved before reviews existed, and reset restores the sample reviews', () => {
            const storage = createMemoryStorage()
            const first = createStore(storage)
            first.addReview(3, REVIEW)
            assert.equal(createStore(storage).getReviews(3).count, 1)

            const oldState = JSON.parse(storage.getItem('shopchrem:v2'))
            delete oldState.reviews
            storage.setItem('shopchrem:v2', JSON.stringify(oldState))
            assert.equal(createStore(storage).getProduct(28).rating_count, 3)

            first.reset()
            assert.equal(first.getReviews(3).count, 0)
            assert.equal(first.getProduct(28).rating_count, 3)
        })

        it('can sort search results by rating', () => {
            const names = store.search({ sort: 'rating' }).map((product) => product.name)
            assert.deepEqual([names[0], store.search({ sort: 'rating' })[0].rating_average], ['Hardcover Ruled Notebook A5', 4.7])
            assert.equal(names.length, 29)
            const unreviewed = store.search({ sort: 'rating' }).slice(-5)
            assert.ok(unreviewed.every((product) => product.rating_count === 0))
        })
    })

    describe('compareProducts', () => {
        it('compares two to four products side by side', () => {
            const comparison = store.compareProducts([28, 29])
            assert.deepEqual(
                comparison.products.map((product) => product.name),
                ['Pulse 3 Smartwatch with AMOLED Screen', 'Smart Watch Ultra Max Plus'],
            )
            const gps = comparison.specs.find((row) => row.name === 'gps')
            assert.deepEqual(gps.values, ['Built-in', null])
            assert.equal(comparison.best_rated_id, 28)
            assert.equal(comparison.cheapest_id, null) // both watches cost 4,799
            assert.equal(store.compareProducts([2, 4]).cheapest_id, 4)
            assert.equal(store.compareProducts([1, 2, 3, 4]).products.length, 4)
        })

        it('accepts ids as numbers in text, and keeps the order given', () => {
            assert.deepEqual(
                store.compareProducts(['29', '28']).products.map((product) => product.id),
                [29, 28],
            )
        })

        it('refuses fewer than two, more than four, repeated, unknown and malformed ids', () => {
            assert.throws(() => store.compareProducts([1]), /between 2 and 4/)
            assert.throws(() => store.compareProducts([1, 2, 3, 4, 5]), /between 2 and 4/)
            assert.throws(() => store.compareProducts([1, 1]), /only once/)
            assert.throws(() => store.compareProducts([1, 999]), /Product 999 not found/)
            assert.throws(() => store.compareProducts([1, 'abc']), /product_id must be an integer/)
            assert.throws(() => store.compareProducts(), /between 2 and 4/)
            assert.throws(() => store.compareProducts('1,2'), /between 2 and 4/)
        })
    })

    describe('persistence', () => {
        it('shares state between stores on the same storage and notifies listeners', () => {
            const storage = createMemoryStorage()
            const first = createStore(storage)
            const second = createStore(storage)
            let notifications = 0
            first.subscribe(() => notifications++)
            first.addToCart(4, 1)
            assert.equal(second.getCart().item_count, 1)
            assert.equal(notifications, 1)
        })

        it('reset restores the seed data', () => {
            store.addToCart(4, 1)
            store.reset()
            assert.equal(store.getCart().items.length, 0)
        })

        it('falls back to a fresh shop when storage is corrupt or throws', () => {
            const corrupt = createStore({ getItem: () => '{not json', setItem: () => {} })
            assert.equal(corrupt.search().length, 29)
            const blocked = createStore({
                getItem: () => {
                    throw new Error('blocked')
                },
                setItem: () => {
                    throw new Error('quota')
                },
            })
            assert.doesNotThrow(() => blocked.addToCart(4, 1))
        })
    })
})
