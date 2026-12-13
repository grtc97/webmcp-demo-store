import { scoreProductData } from '@shared/aeoScore.js'

import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { Badge, DataTable, SectionHeader, Stat, StatRow } from '../widgets'

const RATING_TONES = { Strong: 'good', Fair: 'warn', Weak: 'bad' }

const COLUMNS = [
    { key: 'name', header: 'Product', render: (row) => <a href={'#/product/' + row.id}>{row.name}</a> },
    { key: 'score', header: 'Score', align: 'right' },
    { key: 'rating', header: 'Rating', render: (row) => <Badge tone={RATING_TONES[row.rating]}>{row.rating}</Badge> },
    { key: 'issues', header: 'What is missing', render: (row) => row.issues.join('. ') || 'Nothing' },
]

// Worst first, so the products that need work are at the top.
function buildScoreRows(products) {
    return products
        .map((product) => ({ id: product.id, name: product.name, ...scoreProductData(product) }))
        .sort((first, second) => first.score - second.score)
}

function countByRating(rows, rating) {
    return rows.filter((row) => row.rating === rating).length
}

export function AeoPage() {
    const products = useApi(() => api.searchProducts({}), [], [])
    const rows = buildScoreRows(products)

    return (
        <section className="page wide">
            <SectionHeader
                title="AEO score"
                sub="How well each product's description, specifications and FAQ let an agent answer specific questions."
            />
            <StatRow>
                {Object.keys(RATING_TONES).map((rating) => (
                    <Stat key={rating} label={rating} value={countByRating(rows, rating)} />
                ))}
            </StatRow>
            <DataTable columns={COLUMNS} rows={rows} empty="Loading products…" />
        </section>
    )
}
