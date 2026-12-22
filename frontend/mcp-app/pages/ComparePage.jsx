import { buildComparisonColumns, buildComparisonRows } from '@storefront/utils/comparisonRows'
import { DataTable, SectionHeader } from '@storefront/widgets'

import { ToolButton } from '../components/ToolButton'

export function ComparePage({ snapshot }) {
    const { comparison } = snapshot
    const columns = buildComparisonColumns(comparison.products, (product) => (
        <ToolButton tool="get_product" args={{ product_id: product.id }}>
            {product.name}
        </ToolButton>
    ))

    return (
        <>
            <SectionHeader title="Compare products" sub="Specifications a product does not list show as a dash." />
            <DataTable columns={columns} rows={buildComparisonRows(comparison)} rowKey="label" />
            <div className="app-actions">
                <ToolButton tool="search_products">Back to products</ToolButton>
            </div>
        </>
    )
}
