// The search evaluation set: 15 questions a shopper (or agent) might ask, and what
// should come back. `expected` products must be in the results, `forbidden` ones must
// not be, and a good ranking puts an expected product first.
// `knownGap` marks a case that current matching cannot answer yet. It is scored and
// reported, but does not fail the tests. No case uses it right now.
const HEADPHONES = 'Wireless ANC Over-Ear Headphones'
const PULSE_WATCH = 'Pulse 3 Smartwatch with AMOLED Screen'
const VAGUE_WATCH = 'Smart Watch Ultra Max Plus'

export const SEARCH_CASES = [
    { id: 'headphones', filters: { query: 'wireless headphones' }, expected: [HEADPHONES] },
    { id: 'phone', filters: { query: 'phone' }, expected: ['Nova Smartphone 128GB'] },
    { id: 'laptop', filters: { query: 'laptop' }, expected: ['Notebook Laptop 15.6-inch'] },
    { id: 'study', filters: { query: 'study' }, expected: ['LED Study Lamp'] },
    { id: 'pen', filters: { query: 'pen' }, expected: ['Gel Pen Set 12 Colours', 'Wooden Pen and Pencil Holder'] },
    { id: 'steel', filters: { query: 'steel' }, expected: ['Insulated Steel Flask'] },
    { id: 'speaker', filters: { query: 'bluetooth speaker' }, expected: ['Pocket Bluetooth Speaker'] },
    { id: 'typo-watch', filters: { query: 'smartwach gps' }, expected: [PULSE_WATCH], forbidden: [VAGUE_WATCH] },
    { id: 'typo-headphones', filters: { query: 'hedphones' }, expected: [HEADPHONES] },
    { id: 'filler-words', filters: { query: 'shoes for running' }, expected: ['Daily Running Sneakers'] },
    // AEO pair: only the well-described watch should answer specific questions.
    { id: 'watch-gps', filters: { query: 'smartwatch gps' }, expected: [PULSE_WATCH], forbidden: [VAGUE_WATCH] },
    { id: 'watch-iphone', filters: { query: 'watch iphone' }, expected: [PULSE_WATCH], forbidden: [VAGUE_WATCH] },
    { id: 'watch-swimming', filters: { query: 'swimming' }, expected: [PULSE_WATCH], forbidden: [VAGUE_WATCH] },
    {
        id: 'apparel-budget',
        filters: { category: 'Apparel', max_price: 900, sort: 'price_asc' },
        expected: ['Everyday Cotton Tee', 'Genuine Leather Bifold Wallet'],
        forbidden: ['Daily Running Sneakers'],
    },
    { id: 'synonym', filters: { query: 'earphones' }, expected: [HEADPHONES] },
]
