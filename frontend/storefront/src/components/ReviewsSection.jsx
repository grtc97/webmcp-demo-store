import { useState } from 'react'

import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import { EMPTY_REVIEW_FORM, ReviewFormFields, ReviewItem, ReviewSummary } from './reviewParts'

const REVIEWS_SHOWN = 20

function ReviewForm({ productId, run }) {
    const [form, setForm] = useState(EMPTY_REVIEW_FORM)
    const [isSubmitting, setIsSubmitting] = useState(false)

    async function submitReview(event) {
        event.preventDefault()
        setIsSubmitting(true)
        const result = await run(() => api.addReview(productId, { ...form, rating: Number(form.rating) }), 'Review added')
        setIsSubmitting(false)
        if (result) {
            setForm(EMPTY_REVIEW_FORM)
        }
    }

    return (
        <form className="review-form card" onSubmit={submitReview} noValidate aria-label="Write a review">
            <h3>Write a review</h3>
            <p className="sub">Reviews are public. Use your first name, and do not include an email address or phone number.</p>
            <ReviewFormFields form={form} onChange={setForm} />
            <button className="w-btn primary" type="submit" disabled={isSubmitting}>
                Submit review
            </button>
        </form>
    )
}

export function ReviewsSection({ product, run }) {
    const data = useApi(() => api.getReviews(product.id, { limit: REVIEWS_SHOWN }), [product.id], null)
    if (!data) {
        return null
    }

    return (
        <section className="reviews">
            <h2>Customer reviews</h2>
            <p className="sub">The reviews shown here are fictional samples for this demo, plus any you add.</p>
            <ReviewSummary data={data} />
            {data.reviews.length === 0 ? (
                <p className="w-empty">No reviews yet. Be the first to write one.</p>
            ) : (
                data.reviews.map((review) => <ReviewItem key={review.id} review={review} />)
            )}
            {data.has_more && (
                <p className="sub">
                    Showing the newest {data.reviews.length} of {data.count} reviews.
                </p>
            )}
            <ReviewForm productId={product.id} run={run} />
        </section>
    )
}
