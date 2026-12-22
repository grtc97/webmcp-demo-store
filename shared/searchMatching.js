// Turns what a shopper typed into search terms, and checks them against product text.
// Three things make matching more forgiving than plain word matching:
//   - filler words ("for", "the", "does") are ignored,
//   - a plural also matches its singular ("shoes" finds "shoe"),
//   - a few everyday synonyms count ("earphones" finds headphones, "shoes" finds sneakers).
// Every term must still be found somewhere in the product, so nothing matches by accident.

const STOP_WORDS = new Set([
    ...['a', 'an', 'the', 'for', 'with', 'and', 'or', 'of', 'to', 'in', 'on', 'my', 'me', 'i', 'is', 'are'],
    ...['do', 'does', 'can', 'it', 'some', 'any', 'please', 'want', 'need', 'looking', 'find', 'show', 'has', 'have', 'there'],
])

// Words in one group mean about the same thing to a shopper.
const SYNONYM_GROUPS = [
    ['headphones', 'earphones', 'earbuds', 'headset'],
    ['shoes', 'sneakers', 'trainers', 'footwear'],
    ['phone', 'smartphone', 'mobile', 'cellphone'],
    ['tee', 't-shirt', 'tshirt'],
    ['backpack', 'daypack', 'rucksack'],
    ['power bank', 'powerbank', 'charger'],
    ['sunscreen', 'sunblock', 'sun cream'],
    ['flask', 'bottle', 'tumbler'],
    ['dumbbells', 'weights'],
    ['holder', 'organizer', 'organiser'],
]

const EXACT_FACTOR = 1
// A synonym counts a little less than the word the shopper actually typed.
const SYNONYM_FACTOR = 0.9
const MIN_LENGTH_TO_SINGULARIZE = 4
// Typos: a word of 5 or more letters may match a product word with one slip (two from 8 letters).
const MIN_FUZZY_LENGTH = 5
const LONG_WORD_LENGTH = 8

function stripPunctuation(word) {
    return word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
}

// "shoes" -> ["shoes", "shoe"]; "boxes" -> ["boxes", "boxe", "box"]. Short words are left alone.
// "es" is only cut after s, x, z, ch or sh, so "shoes" does not become "sho".
const ES_PLURAL_STEM = /(s|x|z|ch|sh)$/

function singularForms(word) {
    const forms = [word]
    if (word.length >= MIN_LENGTH_TO_SINGULARIZE && word.endsWith('s')) {
        forms.push(word.slice(0, -1))
        if (word.endsWith('es') && ES_PLURAL_STEM.test(word.slice(0, -2))) {
            forms.push(word.slice(0, -2))
        }
    }
    return forms
}

// Synonym groups list plural words, so a typed singular ("shoe") is looked up as "shoes" too.
function findSynonyms(word) {
    const forms = new Set([...singularForms(word), `${word}s`])
    const group = SYNONYM_GROUPS.find((members) => members.some((member) => forms.has(member))) ?? findGroupByTypo(word)
    return group ? group.filter((member) => !forms.has(member)) : []
}

// A typo of a one-word synonym ("earbds", "shose") still finds its group.
function findGroupByTypo(word) {
    if (word.length < MIN_FUZZY_LENGTH) {
        return undefined
    }
    const limit = allowedTypos(word)
    return SYNONYM_GROUPS.find((members) =>
        members.some((member) => member.length >= MIN_FUZZY_LENGTH && member[0] === word[0] && editDistance(word, member, limit) <= limit),
    )
}

// A word may be a typo when it is long enough, plain letters, and not a word the shop already
// uses (in any singular or plural form): a correctly spelled word is never "corrected".
function isTypoCandidate(word, knownWords) {
    if (!new RegExp(`^[a-z]{${MIN_FUZZY_LENGTH},}$`).test(word)) {
        return false
    }
    return !(knownWords && [...singularForms(word), `${word}s`].some((form) => knownWords.has(form)))
}

// One term: the word typed, and every text that counts as a match with how much it counts.
// A typed word may match inside a longer word; a synonym must match as a whole word, so
// "tee" does not match "steel".
function buildTerm(word, knownWords) {
    const alternatives = new Map()
    singularForms(word).forEach((form) => alternatives.set(form, { text: form, factor: EXACT_FACTOR, wholeWordOnly: false }))
    findSynonyms(word)
        .flatMap(singularForms)
        .forEach((form) => {
            if (!alternatives.has(form)) {
                alternatives.set(form, { text: form, factor: SYNONYM_FACTOR, wholeWordOnly: true })
            }
        })
    return { word, alternatives: [...alternatives.values()], fuzzy: isTypoCandidate(word, knownWords) }
}

// `knownWords` (optional) is every word the shop uses; words in it are never treated as typos.
export function parseQuery(query, { knownWords } = {}) {
    const words = String(query).toLowerCase().split(/\s+/).map(stripPunctuation).filter(Boolean)
    const meaningful = words.filter((word) => !STOP_WORDS.has(word))
    // A query made only of filler words is kept as typed, rather than matching everything.
    return (meaningful.length ? meaningful : words).map((word) => buildTerm(word, knownWords))
}

function escapeForPattern(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// True when `text` holds the whole word or phrase, optionally as a plural.
export function containsWholeWord(text, word) {
    return new RegExp(`(^|[^a-z0-9])${escapeForPattern(word)}(s|es)?([^a-z0-9]|$)`).test(text)
}

function alternativeMatches(searchText, alternative) {
    return alternative.wholeWordOnly ? containsWholeWord(searchText, alternative.text) : searchText.includes(alternative.text)
}

// How many slips (a letter added, missing, wrong, or two swapped) still count as the same word.
export function allowedTypos(word) {
    return word.length >= LONG_WORD_LENGTH ? 2 : 1
}

// Fewest edits that turn one word into the other (letters added, removed, changed, or two
// neighbours swapped). Stops early and returns limit + 1 when the words are further apart than `limit`.
export function editDistance(first, second, limit) {
    if (Math.abs(first.length - second.length) > limit) {
        return limit + 1
    }
    const rows = Array.from({ length: first.length + 1 }, (_, row) => [row, ...Array(second.length).fill(0)])
    for (let column = 1; column <= second.length; column++) {
        rows[0][column] = column
    }
    for (let row = 1; row <= first.length; row++) {
        for (let column = 1; column <= second.length; column++) {
            const cost = first[row - 1] === second[column - 1] ? 0 : 1
            rows[row][column] = Math.min(rows[row - 1][column] + 1, rows[row][column - 1] + 1, rows[row - 1][column - 1] + cost)
            const isSwap = row > 1 && column > 1 && first[row - 1] === second[column - 2] && first[row - 2] === second[column - 1]
            if (isSwap) {
                rows[row][column] = Math.min(rows[row][column], rows[row - 2][column - 2] + 1)
            }
        }
    }
    return rows[first.length][second.length]
}

// True when some word of `text` is a typo of `word`. The first letters must agree, because
// people rarely get the first letter wrong and it keeps unrelated words apart.
export function containsFuzzyWord(text, word) {
    const limit = allowedTypos(word)
    return text
        .split(/[^a-z0-9]+/)
        .some((candidate) => candidate.length > 0 && candidate[0] === word[0] && editDistance(candidate, word, limit) <= limit)
}

export function termMatches(searchText, term) {
    return (
        term.alternatives.some((alternative) => alternativeMatches(searchText, alternative)) ||
        (term.fuzzy && containsFuzzyWord(searchText, term.word))
    )
}

export function matchesAllTerms(searchText, terms) {
    return terms.every((term) => termMatches(searchText, term))
}
