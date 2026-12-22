import { Star } from 'lucide-react'

const STAR_COUNT = 5

/**
 * Star rating. Props: value (the average, or null when there are no reviews), count (number of reviews),
 * size (star size in px, default 14), showNumbers (default true).
 */
export function Rating({ value, count = 0, size = 14, showNumbers = true }) {
    const hasRating = value !== null && value !== undefined
    const filledStars = hasRating ? Math.round(value) : 0
    const label = hasRating ? `Rated ${value} out of 5 from ${count} review${count === 1 ? '' : 's'}` : 'No reviews yet'

    return (
        <span className="w-rating" role="img" aria-label={label}>
            {Array.from({ length: STAR_COUNT }, (_, index) => (
                <Star
                    key={index}
                    size={size}
                    className={index < filledStars ? 'on' : ''}
                    fill={index < filledStars ? 'currentColor' : 'none'}
                />
            ))}
            {showNumbers && <small>{hasRating ? `${value} (${count})` : 'No reviews'}</small>}
        </span>
    )
}
