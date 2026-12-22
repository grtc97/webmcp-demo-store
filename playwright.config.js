// Browser tests for the website and the MCP App, run in headless Chromium.
//   npm run test:e2e        the checks
//   npm run screenshots     rewrites the README screenshots in docs/screenshots/
// Both dev servers are started automatically (and reused when they are already running).
import { defineConfig, devices } from '@playwright/test'

const STOREFRONT_PORT = 5174
const MCP_APP_PORT = 5199

export const STOREFRONT_URL = `http://localhost:${STOREFRONT_PORT}`
export const MCP_APP_PREVIEW_URL = `http://127.0.0.1:${MCP_APP_PORT}/preview.html`

export default defineConfig({
    testDir: './e2e',
    outputDir: './test-results',
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 30_000,
    expect: { timeout: 7_000 },
    reporter: [['list']],
    use: {
        ...devices['Desktop Chrome'],
        baseURL: STOREFRONT_URL,
        viewport: { width: 1280, height: 800 },
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    projects: [
        { name: 'tests', testIgnore: '**/screenshots.spec.js' },
        { name: 'screenshots', testMatch: '**/screenshots.spec.js' },
    ],
    webServer: [
        {
            command: `npx vite --config frontend/storefront/vite.config.js --port ${STOREFRONT_PORT} --strictPort --no-open`,
            url: STOREFRONT_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 60_000,
        },
        {
            command: `npx vite --config frontend/mcp-app/vite.config.js --host 127.0.0.1 --port ${MCP_APP_PORT} --strictPort`,
            url: MCP_APP_PREVIEW_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 60_000,
        },
    ],
})
