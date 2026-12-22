// Carries the id of the request being handled down to the tool code, so a tool log line
// can be matched with its request log line without passing the id through every call.
import { AsyncLocalStorage } from 'node:async_hooks'

const storage = new AsyncLocalStorage()

export function runWithRequestId(requestId, work) {
    return storage.run({ requestId }, work)
}

export function currentRequestId() {
    return storage.getStore()?.requestId ?? '-'
}
