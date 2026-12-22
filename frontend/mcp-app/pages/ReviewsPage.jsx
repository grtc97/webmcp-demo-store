import { EmptyState } from '@storefront/components/EmptyState'
import { ReviewItem, ReviewSummary } from '@storefront/components/reviewParts'
import { SectionHeader } from '@storefront/widgets'

import { ReviewForm } from '../components/ReviewForm'
import { ToolButton } from '../components/ToolButton'

export function ReviewsPage({ snapshot }) {
    const { product, reviews, added } = snapshot

    return (
        <>
            <SectionHeader
                title={`Reviews: ${product.name}`}
                sub="The sample reviews in this demo are fictional."
                action={
                    <ToolButton tool="get_product" args={{ product_id: product.id }}>
                        View product
                    </ToolButton>
                }
            />
            <ReviewSummary data={reviews} />
            {added && (
                <p className="app-msg" role="status">
                    Thank you, your review was added.
                </p>
            )}
            {reviews.reviews.length === 0 && <EmptyState>No reviews yet. Be the first to write one.</EmptyState>}
            {reviews.reviews.map((review) => (
                <ReviewItem key={review.id} review={review} isNew={review.id === added?.id} />
            ))}
            {reviews.has_more && (
                <div className="app-actions">
                    <ToolButton
                        tool="get_reviews"
                        args={{ product_id: product.id, offset: reviews.offset + reviews.limit, limit: reviews.limit }}
                    >
                        More reviews
                    </ToolButton>
                </div>
            )}
            <ReviewForm productId={product.id} />
        </>
    )
}
