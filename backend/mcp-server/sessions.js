// Keeps track of the open MCP sessions. Each session owns its own shop, so one
// client's cart and orders never show up in another client's chat.
// Pure bookkeeping: the caller closes whatever a removed entry holds.
const DEFAULT_TTL_MS = 30 * 60 * 1000
const DEFAULT_MAX_SESSIONS = 100

export function createSessionRegistry({ ttlMs = DEFAULT_TTL_MS, maxSessions = DEFAULT_MAX_SESSIONS, now = Date.now } = {}) {
    const sessions = new Map()

    function add(id, entry) {
        sessions.set(id, { ...entry, lastUsedAt: now() })
    }

    // Looking a session up counts as using it, which keeps an active chat alive.
    function get(id) {
        const entry = sessions.get(id)
        if (entry) {
            entry.lastUsedAt = now()
        }
        return entry
    }

    function remove(id) {
        const entry = sessions.get(id)
        sessions.delete(id)
        return entry
    }

    // Takes out sessions that were idle for longer than the time limit and returns them.
    function removeExpired() {
        const expired = []
        for (const [id, entry] of sessions) {
            if (now() - entry.lastUsedAt > ttlMs) {
                sessions.delete(id)
                expired.push({ id, ...entry })
            }
        }
        return expired
    }

    function isFull() {
        return sessions.size >= maxSessions
    }

    return { add, get, remove, removeExpired, isFull, size: () => sessions.size, ids: () => [...sessions.keys()] }
}
