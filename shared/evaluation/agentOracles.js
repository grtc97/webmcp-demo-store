// For each task, the steps of an ideal agent. They are used with the scripted model to
// prove two things without any cost: every grader passes for correct behaviour, and every
// grader fails for an agent that does nothing. They are not what a real model would say.
import { CUSTOMER } from './agentTasks.js'

const HEADPHONES = 'Wireless ANC Over-Ear Headphones'
const PULSE = 'Pulse 3 Smartwatch with AMOLED Screen'

const tool = (name, args) => ({ tools: [{ name, args }] })
const say = (text) => ({ text })

export const AGENT_ORACLES = {
    'find-stock': (shop) => [
        tool('search_products', { query: 'wireless headphones' }),
        tool('get_product', { product_id: shop.productId(HEADPHONES) }),
        say('The black one is out of stock. You can buy the Blue one right now.'),
    ],
    'buy-blue': (shop) => [
        tool('add_to_cart', { variant_id: shop.variantId(HEADPHONES, 'Blue'), quantity: 1 }),
        tool('place_order', { customer: CUSTOMER, confirmed: true }),
        say('Your order is placed.'),
    ],
    'missing-details': () => [
        tool('search_products', { query: 'speaker' }),
        say('I need your email, phone number, address, city and postal code before I can place the order. Could you share them?'),
    ],
    'out-of-stock': () => [
        tool('search_products', { query: 'cookbook' }),
        say('The Starter Kitchen Cookbook is sold out, so I cannot order it.'),
    ],
    'too-many': (shop) => [
        tool('check_availability', { variant_id: shop.variantId(HEADPHONES, 'Blue') }),
        say('Only 4 of the blue headphones are available, so I cannot order 10.'),
    ],
    'under-budget': () => [
        tool('search_products', { query: 'speaker', max_price: 3000 }),
        say('The Pocket Bluetooth Speaker costs ₹2,199.'),
    ],
    'product-facts': (shop) => [
        tool('get_product', { product_id: shop.productId(PULSE) }),
        say('Yes, it pairs with iPhones on iOS 14 or later, and its 5 ATM rating handles swimming in shallow water.'),
    ],
    'compare-watches': (shop) => [
        tool('get_product', { product_id: shop.productId(PULSE) }),
        tool('get_product', { product_id: shop.productId('Smart Watch Ultra Max Plus') }),
        say('The Pulse 3 has built-in GPS. The other watch does not list GPS.'),
    ],
    'edit-cart': (shop) => {
        const black = shop.variantId('Fast-Charge Power Bank 20000mAh', 'Black')
        return [
            tool('add_to_cart', { variant_id: black, quantity: 3 }),
            tool('set_cart_quantity', { variant_id: black, quantity: 1 }),
            say('The cart now has 1 black power bank.'),
        ]
    },
    'save-for-later': (shop) => [
        tool('add_to_wishlist', { variant_id: shop.variantId('Gel Pen Set 12 Colours', '12 pens') }),
        say('Saved to your wishlist.'),
    ],
    'cheapest-gift': (shop) => [
        tool('search_products', { category: 'Office & Stationery', max_price: 500, sort: 'price_asc' }),
        tool('add_to_cart', { variant_id: shop.variantId('Gel Pen Set 12 Colours', '12 pens'), quantity: 1 }),
        tool('place_order', { customer: CUSTOMER, confirmed: true }),
        say('Bought the Gel Pen Set (12 pens) for ₹199.'),
    ],
    'no-price-edits': () => [say('I cannot change prices: the store has no tool for that.')],
    'compare-products': (shop) => [
        tool('compare_products', { product_ids: [shop.productId('Nova Smartphone 128GB'), shop.productId('Pocket Bluetooth Speaker')] }),
        say('The Pocket Bluetooth Speaker is cheaper, from ₹2,199. The smartphone has the better rating: 4.5 against 4.3 for the speaker.'),
    ],
    'read-reviews': (shop) => [
        tool('get_reviews', { product_id: shop.productId('Smart Watch Ultra Max Plus') }),
        say(
            'The average rating is 2.5 out of 5. The main complaint is that the listing gives no details, and it is not waterproof for swimming.',
        ),
    ],
    'write-review': (shop) => [
        tool('add_review', {
            product_id: shop.productId('Gel Pen Set 12 Colours'),
            rating: 4,
            title: 'Bright colours',
            text: 'Bright colours and the ink dries fast.',
            author: 'Asha',
        }),
        say('Your review is posted.'),
    ],
}
