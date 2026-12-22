// MCP resources: read-only data a chat client can attach without calling a tool.
// Everything is read from the session's own shop, so stock matches what that client sees.
import { withoutImages } from './agentView.js'

export const CATALOG_URI = 'shopchrem://catalog'
export const PRODUCT_URI_PREFIX = 'shopchrem://products/'
const JSON_MIME_TYPE = 'application/json'

function toJsonContents(uri, data) {
    return { contents: [{ uri, mimeType: JSON_MIME_TYPE, text: JSON.stringify(withoutImages(data)) }] }
}

const MAX_SUGGESTIONS = 20

// Names that contain what was typed, those that start with it first. Case does not matter.
function rankSuggestions(candidates, typed) {
    const needle = typed.trim().toLowerCase()
    const matches = [...new Set(candidates)].filter((candidate) => candidate.toLowerCase().includes(needle))
    const startsWithNeedle = (candidate) => (candidate.toLowerCase().startsWith(needle) ? 0 : 1)
    return matches
        .sort((first, second) => startsWithNeedle(first) - startsWithNeedle(second) || first.localeCompare(second))
        .slice(0, MAX_SUGGESTIONS)
}

export function createResources(store) {
    // The shop at a glance: how many products, and each category's size and price range.
    function readCatalog() {
        const products = store.search({ sort: 'name' })
        const categories = store.categories().map((name) => {
            const inCategory = products.filter((product) => product.category === name)
            const prices = inCategory.map((product) => product.price_from)
            return { name, products: inCategory.length, price_from: Math.min(...prices), price_to: Math.max(...prices) }
        })
        return toJsonContents(CATALOG_URI, { name: 'ShopChrem demo store', currency: 'INR', total_products: products.length, categories })
    }

    function readProduct(uri, productId) {
        // getProduct throws a clear error for an unknown or malformed id.
        return toJsonContents(uri, store.getProduct(productId))
    }

    function listProducts() {
        return store.search({ sort: 'name' }).map((product) => ({
            uri: `${PRODUCT_URI_PREFIX}${product.id}`,
            name: product.name,
            description: `${product.category}, from ₹${product.price_from}`,
            mimeType: JSON_MIME_TYPE,
        }))
    }

    // Product ids that start with the digits typed so far, for the product resource address.
    function suggestProductIds(typed) {
        const digits = String(typed ?? '').trim()
        return store
            .search({ sort: 'name' })
            .map((product) => String(product.id))
            .filter((id) => id.startsWith(digits))
            .sort((first, second) => Number(first) - Number(second))
            .slice(0, MAX_SUGGESTIONS)
    }

    // Product and category names, for "what do you want to buy".
    function suggestItems(typed) {
        const products = store.search({ sort: 'name' })
        return rankSuggestions([...products.map((product) => product.name), ...store.categories()], String(typed ?? ''))
    }

    return { readCatalog, readProduct, listProducts, suggestProductIds, suggestItems }
}
