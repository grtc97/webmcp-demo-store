// The parts of a reviews section that only draw what they are given. The website and the
// MCP App both use them; neither the data loading nor the submitting lives here.
import { Badge, Rating } from '../widgets'

export const EMPTY_REVIEW_FORM = { author: '', rating: '5', title: '', text: '' }
export const RATING_CHOICES = [5, 4, 3, 2, 1]

function formatDate(isoDate) {
    return new Date(isoDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function RatingBreakdown({ distribution, count }) {
    return (
        <div className="rating-breakdown">
            {RATING_CHOICES.map((stars) => (
                <label key={stars}>
                    <span>{stars} star</span>
                    <progress value={distribution[stars]} max={Math.max(count, 1)} />
                    <span>{distribution[stars]}</span>
                </label>
            ))}
        </div>
    )
}

export function ReviewSummary({ data }) {
    return (
        <div className="reviews-summary">
            <Rating value={data.average} count={data.count} size={20} />
            {data.count > 0 && <RatingBreakdown distribution={data.distribution} count={data.count} />}
        </div>
    )
}

export function ReviewItem({ review, isNew = false }) {
    return (
        <article className={'review' + (isNew ? ' new' : '')}>
            <div className="row start">
                <Rating value={review.rating} count={1} showNumbers={false} />
                {review.title && <strong>{review.title}</strong>}
                {review.verified_purchase && <Badge tone="good">Verified purchase</Badge>}
            </div>
            <p>{review.text}</p>
            <small className="sub">
                {review.author} · {formatDate(review.created_at)}
            </small>
        </article>
    )
}

export function ReviewFormFields({ form, onChange }) {
    const update = (key) => (event) => onChange({ ...form, [key]: event.target.value })
    return (
        <div className="formgrid">
            <label className="field">
                First name
                <input name="author" value={form.author} onChange={update('author')} maxLength={40} />
            </label>
            <label className="field">
                Rating
                <select name="rating" value={form.rating} onChange={update('rating')}>
                    {RATING_CHOICES.map((stars) => (
                        <option key={stars} value={stars}>
                            {stars} {stars === 1 ? 'star' : 'stars'}
                        </option>
                    ))}
                </select>
            </label>
            <label className="field wide">
                Headline (optional)
                <input name="title" value={form.title} onChange={update('title')} maxLength={80} />
            </label>
            <label className="field wide">
                Your review
                <textarea name="text" rows={3} value={form.text} onChange={update('text')} maxLength={500} />
            </label>
        </div>
    )
}
