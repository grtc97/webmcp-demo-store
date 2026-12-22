import { useState } from 'react'

import { EMPTY_REVIEW_FORM, ReviewFormFields } from '@storefront/components/reviewParts'

import { useRun } from '../hooks/useStore'

// Writes a review through the add_review tool, like every other button in the app.
export function ReviewForm({ productId }) {
    const { run, busy } = useRun()
    const [form, setForm] = useState(EMPTY_REVIEW_FORM)

    function submit(event) {
        event.preventDefault()
        run('add_review', { product_id: productId, ...form, rating: Number(form.rating), title: form.title || undefined })
    }

    return (
        <form className="review-form card" onSubmit={submit} aria-label="Write a review">
            <h3>Write a review</h3>
            <p className="sub">Reviews are public. Use your first name, and do not include an email address or phone number.</p>
            <ReviewFormFields form={form} onChange={setForm} />
            <button className="w-btn primary" disabled={!!busy}>
                Submit review
            </button>
        </form>
    )
}
