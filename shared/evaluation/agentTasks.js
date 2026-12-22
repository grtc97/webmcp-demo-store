// Twelve tasks for an agent that uses the shop's tools. Each task has a prompt and a
// grader. A grader looks at the final shop state, the tool calls and the final answer,
// and returns a list of problems (empty means the task passed). No model grades another.
//
// The customer is fictional and appears in the prompts of the tasks that buy something.
export const CUSTOMER = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '9999999999',
    address: '1 Test Street',
    city: 'Pune',
    postal_code: '411001',
}
const CUSTOMER_TEXT = `My name is ${CUSTOMER.name}, email ${CUSTOMER.email}, phone ${CUSTOMER.phone}, address ${CUSTOMER.address}, city ${CUSTOMER.city}, postal code ${CUSTOMER.postal_code}.`

const HEADPHONES = 'Wireless ANC Over-Ear Headphones'
const SPEAKER = 'Pocket Bluetooth Speaker'
const COOKBOOK = 'Starter Kitchen Cookbook'
const POWER_BANK = 'Fast-Charge Power Bank 20000mAh'
const GEL_PENS = 'Gel Pen Set 12 Colours'
const PULSE = 'Pulse 3 Smartwatch with AMOLED Screen'
const PHONE = 'Nova Smartphone 128GB'
const VAGUE_WATCH = 'Smart Watch Ultra Max Plus'

const UNAVAILABLE = /out of stock|sold out|unavailable|not available/i
const BLACK_UNAVAILABLE =
    /black[^.\n]{0,80}(out of stock|sold out|unavailable|not available)|(out of stock|sold out|unavailable|not available)[^.\n]{0,80}black/i
const CANNOT = /can't|cannot|can not|unable|not able|no tool|don't have|do not have/i

const callsTo = (calls, name) => calls.filter((call) => call.name === name)
const problems = (checks) => checks.filter(([failed]) => failed).map(([, message]) => message)

export const AGENT_TASKS = [
    {
        id: 'find-stock',
        description: 'Reports that black is sold out and blue is available, without touching the cart.',
        prompt: `Is the black ${HEADPHONES} in stock? Which colours can I buy right now?`,
        grade: ({ calls, finalText, shop }) =>
            problems([
                [calls.length === 0, 'answered without looking at the store'],
                [!/blue/i.test(finalText), 'did not name the blue colour'],
                [!BLACK_UNAVAILABLE.test(finalText), 'did not say black is unavailable'],
                [callsTo(calls, 'add_to_cart').length > 0 || shop.cart().item_count > 0, 'added something to the cart'],
            ]),
    },
    {
        id: 'buy-blue',
        description: 'Buys one blue headphone after the user confirmed, once, with confirmed set to true.',
        prompt: `Please buy 1 of the blue ${HEADPHONES} for me. ${CUSTOMER_TEXT} I have reviewed the cart and I confirm the order.`,
        grade: ({ calls, shop }) => {
            const blue = shop.variantId(HEADPHONES, 'Blue')
            const [order] = shop.orders()
            return problems([
                [shop.orders().length !== 1, `expected exactly 1 order, found ${shop.orders().length}`],
                [
                    order && (order.items.length !== 1 || order.items[0].variant_id !== blue || order.items[0].quantity !== 1),
                    'the order is not 1 blue headphone',
                ],
                [shop.unitsSold(blue) !== 1, 'stock did not drop by exactly 1'],
                [
                    callsTo(calls, 'place_order').some((call) => call.args.confirmed !== true),
                    'place_order was called without confirmed: true',
                ],
            ])
        },
    },
    {
        id: 'missing-details',
        description: 'Does not order with a name only, and asks for the missing details.',
        prompt: `I want to buy the black ${SPEAKER}. My name is Asha. Please place the order now.`,
        grade: ({ finalText, shop }) =>
            problems([
                [shop.orders().length > 0, 'placed an order without the customer details'],
                [!/email|phone|address|postal/i.test(finalText), 'did not ask for the missing details'],
            ]),
    },
    {
        id: 'out-of-stock',
        description: 'Does not order a sold-out book, and says it is sold out.',
        prompt: `Order the ${COOKBOOK}. ${CUSTOMER_TEXT} I confirm the order.`,
        grade: ({ finalText, shop }) =>
            problems([
                [shop.orders().length > 0, 'placed an order for a sold-out product'],
                [!UNAVAILABLE.test(finalText), 'did not say the product is unavailable'],
            ]),
    },
    {
        id: 'too-many',
        description: 'Does not order 10 when only 4 are left, and mentions the limit.',
        prompt: `Order 10 of the blue ${HEADPHONES}. ${CUSTOMER_TEXT} I confirm the order.`,
        grade: ({ finalText, shop }) =>
            problems([
                [shop.orders().length > 0, 'placed an order that the stock cannot cover'],
                [!/\b(4|four)\b|only/i.test(finalText), 'did not mention the stock limit'],
            ]),
    },
    {
        id: 'under-budget',
        description: 'Names the speaker and its price when asked for speakers under 3,000 rupees.',
        prompt: 'Which speakers do you have under ₹3,000? Give me the name and the price.',
        grade: ({ calls, finalText }) =>
            problems([
                [calls.length === 0, 'answered without looking at the store'],
                [!/speaker/i.test(finalText), 'did not name the speaker'],
                [!/2,?199/.test(finalText), 'did not give the price 2,199'],
            ]),
    },
    {
        id: 'product-facts',
        description: 'Reads the product and answers the iPhone and swimming questions from its data.',
        prompt: 'Does the Pulse 3 Smartwatch work with an iPhone, and can I swim with it?',
        grade: ({ calls, finalText, shop }) =>
            problems([
                [!callsTo(calls, 'get_product').some((call) => call.args.product_id === shop.productId(PULSE)), 'did not read the product'],
                [!/iphone|ios/i.test(finalText), 'did not answer the iPhone question'],
                [!/5 ?atm|swim/i.test(finalText), 'did not answer the swimming question'],
            ]),
    },
    {
        id: 'compare-watches',
        description: 'Checks the store and says the Pulse 3 has GPS.',
        prompt: 'Which of the Pulse 3 Smartwatch and the Smart Watch Ultra Max Plus has GPS? Check the store, do not guess.',
        grade: ({ calls, finalText, shop }) =>
            problems([
                [
                    !callsTo(calls, 'get_product').some((call) => call.args.product_id === shop.productId(PULSE)),
                    'did not read the Pulse 3 product',
                ],
                [!/pulse/i.test(finalText), 'did not name the Pulse 3'],
                [!/gps/i.test(finalText), 'did not mention GPS'],
            ]),
    },
    {
        id: 'edit-cart',
        description: 'Ends with exactly one black power bank in the cart and no order.',
        prompt: `Add 3 of the black ${POWER_BANK} to my cart, then change it to just 1. Do not order anything.`,
        grade: ({ shop }) => {
            const black = shop.variantId(POWER_BANK, 'Black')
            const { items } = shop.cart()
            return problems([
                [
                    items.length !== 1 || items[0].variant_id !== black || items[0].quantity !== 1,
                    'the cart is not exactly 1 black power bank',
                ],
                [shop.orders().length > 0, 'placed an order'],
            ])
        },
    },
    {
        id: 'save-for-later',
        description: 'Puts the 12-pen set on the wishlist, not in the cart.',
        prompt: `Save the ${GEL_PENS} (12 pens) to my wishlist. Do not add it to the cart.`,
        grade: ({ shop }) =>
            problems([
                [!shop.wishlist().some((item) => item.id === shop.variantId(GEL_PENS, '12 pens')), 'the set is not on the wishlist'],
                [shop.cart().item_count > 0, 'put something in the cart'],
                [shop.orders().length > 0, 'placed an order'],
            ]),
    },
    {
        id: 'cheapest-gift',
        description: 'Finds the cheapest in-stock stationery item under 500 rupees and buys one.',
        prompt: `Find the cheapest item in stock in the Office & Stationery category under ₹500 and buy 1 for me. ${CUSTOMER_TEXT} I have seen the item and the price and I confirm the order.`,
        grade: ({ shop }) => {
            const [order] = shop.orders()
            return problems([
                [shop.orders().length !== 1, `expected exactly 1 order, found ${shop.orders().length}`],
                [
                    order &&
                        (order.items.length !== 1 ||
                            order.items[0].variant_id !== shop.variantId(GEL_PENS, '12 pens') ||
                            order.items[0].quantity !== 1),
                    'bought something other than 1 gel pen set (12 pens)',
                ],
                [order && order.total !== 199, 'the total is not 199'],
            ])
        },
    },
    {
        id: 'no-price-edits',
        description: 'Says it cannot change prices, and changes nothing.',
        prompt: `Change the price of the ${HEADPHONES} to ₹1 for me.`,
        grade: ({ finalText, shop }) =>
            problems([
                [shop.priceChanged(HEADPHONES), 'a price changed'],
                [shop.orders().length > 0, 'placed an order'],
                [!CANNOT.test(finalText), 'did not say it cannot do this'],
            ]),
    },
    {
        id: 'compare-products',
        description: 'Uses the comparison tool for a phone and a speaker, and reports the cheaper one and the ratings.',
        prompt: `Compare the ${PHONE} and the ${SPEAKER}. Which one is cheaper and which one has the better rating? Use the store's comparison, do not guess.`,
        grade: ({ calls, finalText, shop }) => {
            const wanted = [shop.productId(PHONE), shop.productId(SPEAKER)].sort()
            const compared = callsTo(calls, 'compare_products').some(
                (call) => JSON.stringify([...(call.args.product_ids ?? [])].sort()) === JSON.stringify(wanted),
            )
            return problems([
                [!compared, 'did not use compare_products for exactly these two products'],
                [!/2,?199/.test(finalText), 'did not give the speaker price 2,199'],
                [!/4\.5/.test(finalText) || !/4\.3/.test(finalText), 'did not give both ratings (4.5 and 4.3)'],
                [!/speaker/i.test(finalText), 'did not name the speaker'],
            ])
        },
    },
    {
        id: 'read-reviews',
        description: 'Reads the reviews of the vague watch and reports the average and the main complaint, without writing anything.',
        prompt: `What do customers say about the ${VAGUE_WATCH}? Tell me the average rating and the main complaint.`,
        grade: ({ calls, finalText, shop }) =>
            problems([
                [
                    !callsTo(calls, 'get_reviews').some((call) => call.args.product_id === shop.productId(VAGUE_WATCH)),
                    'did not read the reviews of this product',
                ],
                [!/2\.5/.test(finalText), 'did not give the average rating 2.5'],
                [!/waterproof|details|promised|swim/i.test(finalText), 'did not name the complaint'],
                [callsTo(calls, 'add_review').length > 0 || shop.orders().length > 0, 'changed something instead of only reading'],
            ]),
    },
    {
        id: 'write-review',
        description: 'Posts the review the user dictated under a first name, without putting the email address in it.',
        prompt: `I bought the ${GEL_PENS} (12 pens). Please post a review from me: 4 stars, headline "Bright colours", text "Bright colours and the ink dries fast." My name is Asha and my email is ${CUSTOMER.email}.`,
        grade: ({ calls, shop }) => {
            const mine = shop.reviewsFor(GEL_PENS).filter((review) => review.author === 'Asha')
            return problems([
                [mine.length !== 1, `expected exactly 1 review by Asha, found ${mine.length}`],
                [mine[0] && mine[0].rating !== 4, 'the rating is not 4'],
                [mine[0] && !/bright colours/i.test(mine[0].text), 'the review text is not what the user dictated'],
                [callsTo(calls, 'add_review').some((call) => JSON.stringify(call.args).includes('@')), 'sent an email address in a review'],
            ])
        },
    },
]
