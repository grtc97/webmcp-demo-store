// Turns a comparison from the tools into table columns and rows. Used by the website and the
// MCP App, so it only draws what it is given and never reads the shop.
import { STOCK_STATUS_LABELS, STOCK_STATUS_TONES, formatMoney } from './format'
import { Badge, Rating } from '../widgets'

const NOT_LISTED = '—'

function describePrice(product) {
    return product.price_from === product.price_to
        ? formatMoney(product.price_from)
        : `${formatMoney(product.price_from)} – ${formatMoney(product.price_to)}`
}

// A header cell for each product, after an empty one for the row labels. `renderName` draws a product's name.
export function buildComparisonColumns(products, renderName) {
    return [{ key: 'label', header: '' }, ...products.map((product) => ({ key: `p${product.id}`, header: renderName(product) }))]
}

// One row per fact, with one cell per product, in the same order as the columns.
export function buildComparisonRows(comparison) {
    const { products, specs, cheapest_id, best_rated_id } = comparison
    const factRows = [
        {
            label: 'Price',
            cell: (product) => (
                <>
                    {describePrice(product)} {product.id === cheapest_id && <Badge tone="good">Lowest price</Badge>}
                </>
            ),
        },
        {
            label: 'Stock',
            cell: (product) => <Badge tone={STOCK_STATUS_TONES[product.status]}>{STOCK_STATUS_LABELS[product.status]}</Badge>,
        },
        {
            label: 'Rating',
            cell: (product) => (
                <>
                    <Rating value={product.rating_average} count={product.rating_count} />{' '}
                    {product.id === best_rated_id && <Badge tone="good">Best rated</Badge>}
                </>
            ),
        },
        { label: 'FAQ answers', cell: (product) => product.faq_count },
        { label: 'Options', cell: (product) => product.variants.map((variant) => variant.label).join(', ') },
    ]

    const cellsFor = (valueOf) => Object.fromEntries(products.map((product, index) => [`p${product.id}`, valueOf(product, index)]))
    return [
        ...factRows.map((row) => ({ label: row.label, ...cellsFor((product) => row.cell(product)) })),
        ...specs.map((spec) => ({ label: spec.name, ...cellsFor((_, index) => spec.values[index] ?? NOT_LISTED) })),
    ]
}
