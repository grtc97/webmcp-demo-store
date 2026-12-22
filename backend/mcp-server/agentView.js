// What the model reads from an MCP tool result. The MCP App gets the full snapshot in
// structuredContent; the text the model sees keeps only what is needed to decide the
// next step: no picture links, no category list, and no cart or wishlist copies that
// the view does not show.
const VIEWS_WITH_CART = new Set(['cart', 'checkout', 'confirmation'])

// Removes picture links anywhere in the data, copying instead of editing it.
export function withoutImages(value) {
    if (Array.isArray(value)) {
        return value.map(withoutImages)
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                .filter(([key]) => key !== 'image' && key !== 'images')
                .map(([key, inner]) => [key, withoutImages(inner)]),
        )
    }
    return value
}

// The data that belongs to one view, in the order it is shown.
function pickViewData(snapshot) {
    const { view, categories, cart, wishlist, filters, ...viewData } = snapshot
    if (view === 'cart' || view === 'checkout') {
        return { view, cart }
    }
    if (view === 'wishlist') {
        return { view, wishlist }
    }
    // The reviews already name the product, so the product header the MCP App needs is left out.
    if (view === 'reviews') {
        return { view, reviews: viewData.reviews, ...(viewData.added ? { added: viewData.added } : {}) }
    }
    return { view, ...viewData, ...(VIEWS_WITH_CART.has(view) ? { cart } : {}) }
}

export function toAgentText(snapshot) {
    return JSON.stringify(withoutImages(pickViewData(snapshot)))
}
