// Storage for the shop that lives in a file, so orders and carts survive a restart.
// Same shape as localStorage (getItem / setItem). The file holds one JSON object of
// key -> value, is written in one step (temp file, then rename) so a crash cannot leave
// half a file, and is readable by the owner only because orders hold customer details.
// One process owns the file: it is read once and kept in memory.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { createLogger } from '../../shared/logger.js'

const FILE_MODE = 0o600

function readValues(filePath, logger) {
    if (!existsSync(filePath)) {
        return {}
    }
    try {
        const values = JSON.parse(readFileSync(filePath, 'utf-8'))
        if (values && typeof values === 'object' && !Array.isArray(values)) {
            return values
        }
        throw new Error('the file does not hold a JSON object')
    } catch (error) {
        // Keep the unreadable file for inspection and start with a fresh shop.
        const backupPath = `${filePath}.corrupt`
        renameSync(filePath, backupPath)
        logger.warn(`Could not read ${filePath} (${error.message}). Moved it to ${backupPath} and started a fresh shop.`)
        return {}
    }
}

export function createFileStorage(filePath, { logger = createLogger('file storage') } = {}) {
    mkdirSync(dirname(filePath), { recursive: true })
    const values = readValues(filePath, logger)

    function save() {
        const temporaryPath = `${filePath}.${process.pid}.tmp`
        writeFileSync(temporaryPath, JSON.stringify(values), { mode: FILE_MODE })
        renameSync(temporaryPath, filePath)
    }

    return {
        getItem: (key) => values[key] ?? null,
        setItem(key, value) {
            values[key] = value
            save()
        },
    }
}
