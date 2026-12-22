// Rewrites shared/tools/toolCatalog.snapshot.json from the current tool definitions.
// Run: npm run update:tool-snapshot   (after a deliberate change to a tool)
import { writeFileSync } from 'node:fs'

import { z } from 'zod'

import { buildCatalogSnapshot } from '../shared/tools/catalogSnapshot.js'

const SNAPSHOT_URL = new URL('../shared/tools/toolCatalog.snapshot.json', import.meta.url)

writeFileSync(SNAPSHOT_URL, JSON.stringify(buildCatalogSnapshot(z), null, 2) + '\n')
console.log(`Wrote ${SNAPSHOT_URL.pathname}`)
