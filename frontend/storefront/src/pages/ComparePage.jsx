import { EmptyState } from '../components/EmptyState'
import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { buildComparisonColumns, buildComparisonRows } from '../utils/comparisonRows'
import { DataTable, SectionHeader } from '../widgets'

// "28,29" -> ["28", "29"]. Wrong values are kept, so the store can explain what is wrong.
function parseIds(text) {
    return (text || '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
}

export function ComparePage({ ids }) {
    const result = useApi(() => api.compareProducts(parseIds(ids)).catch((error) => ({ error: error.message })), [ids], null)
    if (result === null) {
        return null
    }
    if (result.error) {
        return (
            <section className="page">
                <EmptyState>
                    {result.error}. <a href="#/">Back to shop</a>
                </EmptyState>
            </section>
        )
    }

    const columns = buildComparisonColumns(result.products, (product) => <a href={'#/product/' + product.id}>{product.name}</a>)

    return (
        <section className="page wide compare">
            <SectionHeader title="Compare products" sub="Specifications a product does not list show as a dash." />
            <DataTable columns={columns} rows={buildComparisonRows(result)} rowKey="label" />
        </section>
    )
}
