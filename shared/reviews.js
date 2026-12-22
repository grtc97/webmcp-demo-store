// Rules for product reviews: what a review may contain, how ratings are summarized and
// how reviews are ordered. Pure functions with no storage, so they are easy to test.
export const MIN_TEXT_LENGTH = 10
export const MAX_TEXT_LENGTH = 500
export const MAX_TITLE_LENGTH = 80
export const MAX_AUTHOR_LENGTH = 40
export const MAX_REVIEWS_PER_PRODUCT = 200
export const DEFAULT_REVIEW_LIMIT = 5
export const MAX_REVIEW_LIMIT = 20
export const REVIEW_SORTS = ['newest', 'highest', 'lowest']

const MIN_RATING = 1
const MAX_RATING = 5
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/
// Seven or more digits in a row, even with spaces, dots, dashes or brackets between them.
const PHONE_PATTERN = /(?:\d[\s().-]*){7,}/

// Reviews are public, so an email address or a phone number must never end up in one.
export function containsPersonalDetails(text) {
    return EMAIL_PATTERN.test(text) || PHONE_PATTERN.test(text)
}

function cleanText(value) {
    return String(value ?? '').trim()
}

// Checks a new review and returns it cleaned up, or throws an error the agent can relay.
export function validateReviewInput({ rating, title, text, author } = {}) {
    const numericRating = Number(rating)
    if (rating === '' || rating == null || !Number.isInteger(numericRating) || numericRating < MIN_RATING || numericRating > MAX_RATING) {
        throw new Error(`rating must be a whole number from ${MIN_RATING} to ${MAX_RATING}`)
    }
    const cleaned = { rating: numericRating, title: cleanText(title), text: cleanText(text), author: cleanText(author) }

    if (cleaned.text.length < MIN_TEXT_LENGTH || cleaned.text.length > MAX_TEXT_LENGTH) {
        throw new Error(`review text must be ${MIN_TEXT_LENGTH} to ${MAX_TEXT_LENGTH} characters`)
    }
    if (cleaned.title.length > MAX_TITLE_LENGTH) {
        throw new Error(`title must be at most ${MAX_TITLE_LENGTH} characters`)
    }
    if (cleaned.author.length < 1 || cleaned.author.length > MAX_AUTHOR_LENGTH) {
        throw new Error(`author must be 1 to ${MAX_AUTHOR_LENGTH} characters`)
    }
    if ([cleaned.title, cleaned.text, cleaned.author].some(containsPersonalDetails)) {
        throw new Error('Reviews are public. Remove email addresses and phone numbers, and use a first name only.')
    }
    return cleaned
}

// Average to one decimal (null when there are no reviews), count and how many of each rating.
export function summarizeRatings(reviews) {
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    reviews.forEach((review) => {
        distribution[review.rating]++
    })
    const total = reviews.reduce((sum, review) => sum + review.rating, 0)
    return {
        count: reviews.length,
        average: reviews.length ? Math.round((total / reviews.length) * 10) / 10 : null,
        distribution,
    }
}

// Returns a sorted copy. Equal reviews keep the newest first.
export function sortReviews(reviews, sort = 'newest') {
    const newestFirst = (first, second) => second.created_at.localeCompare(first.created_at)
    const copy = [...reviews].sort(newestFirst)
    if (sort === 'highest') {
        return copy.sort((first, second) => second.rating - first.rating)
    }
    if (sort === 'lowest') {
        return copy.sort((first, second) => first.rating - second.rating)
    }
    return copy
}
