// A simple fixed-window rate limit per key (here: per client address).
const DEFAULT_WINDOW_MS = 60 * 1000
const PRUNE_ABOVE = 1000

export function createRateLimiter({ limit, windowMs = DEFAULT_WINDOW_MS, now = Date.now } = {}) {
    const windows = new Map()

    // Drops windows that have ended, so the map cannot grow without bound.
    function prune() {
        for (const [key, entry] of windows) {
            if (entry.resetAt <= now()) {
                windows.delete(key)
            }
        }
    }

    // A limit of 0 (or none) switches the limiter off.
    function check(key) {
        if (!limit) {
            return { allowed: true, retryAfterSeconds: 0 }
        }
        if (windows.size > PRUNE_ABOVE) {
            prune()
        }
        const current = now()
        let entry = windows.get(key)
        if (!entry || entry.resetAt <= current) {
            entry = { count: 0, resetAt: current + windowMs }
            windows.set(key, entry)
        }
        entry.count++
        const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - current) / 1000))
        return { allowed: entry.count <= limit, retryAfterSeconds }
    }

    return { check, size: () => windows.size }
}
