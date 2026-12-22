# ShopChrem

[![CI](https://github.com/grtc97/webmcp-demo-store/actions/workflows/ci.yml/badge.svg)](https://github.com/grtc97/webmcp-demo-store/actions/workflows/ci.yml)

A demo online store that shows how a normal website can be made usable by AI agents. The same shop logic is exposed three ways: **WebMCP** tools registered by the web page, an **MCP server** with an in-chat **MCP App** UI, and an **AEO** (Answer Engine Optimization) lesson about product data quality.

There is no database, no REST API, no payment service and no API keys. The whole shop is one JSON document seeded from `shared/products.json`. In the browser it lives in `localStorage`; in the Node server it lives in memory.

## Problem statement

AI assistants usually operate a website by reading the page and clicking around, which is slow and fragile. ShopChrem gives agents a direct, typed interface to the shop instead, and lets a presenter watch the agent work:

| Door                 | What it is                                                                                                                                                                | Runs in                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| WebMCP               | The page registers 15 tools with the browser (`document.modelContext`, falling back to `navigator.modelContext`). A browser-based agent calls them while the page reacts. | The user's browser tab      |
| MCP server + MCP App | A Node HTTP server speaks the Model Context Protocol on `/mcp` with 16 tools, and serves a small React store UI that chat clients render inline.                          | A local Node process        |
| AEO                  | Two near-identical smartwatches differ only in metadata quality. One is always found by the search tool, the other is not.                                                | Same `search_products` tool |

## Screenshots

The demo photos come from Unsplash, and the data in the pictures (products, prices, reviews) is fictional.

|                                                               |                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Shop home](docs/screenshots/shop-home.jpg)                  | ![A themed category](docs/screenshots/shop-category-theme.jpg)    |
| Home, with a category row and a hero                          | A category re-skins the whole store                               |
| ![Product reviews](docs/screenshots/shop-product-reviews.jpg) | ![Compare page](docs/screenshots/shop-compare.jpg)                |
| Ratings and reviews on a product page                         | Two products side by side                                         |
| ![AEO score](docs/screenshots/shop-aeo-score.jpg)             | ![MCP App](docs/screenshots/mcp-app-compare.jpg)                  |
| AEO score page                                                | The same comparison in the MCP App (shown through a preview host) |

The shop on a phone: [docs/screenshots/shop-phone.jpg](docs/screenshots/shop-phone.jpg). Regenerate all of them with `npm run screenshots`.

## Architecture

All business rules live in one place. Every interface is a thin adapter on top of it.

```mermaid
flowchart TB
    subgraph agents["Agents and chat clients"]
        BrowserAgent["Browser agent (WebMCP)"]
        ChatClient["Chat client (ChatGPT, Claude, ...)"]
    end
    subgraph web["Website: frontend/storefront"]
        Pages["React pages"]
        WebTools["WebMCP tools (15)"]
    end
    subgraph server["MCP server: backend/mcp-server"]
        Http["HTTP, sessions, token, rate limit, /metrics"]
        McpTools["MCP tools (16), prompts, resources"]
        McpApp["MCP App: one HTML file"]
    end
    subgraph core["shared/"]
        Tools["Tool catalog and handlers"]
        Store["Shop rules: store.js"]
        Data["products.json, reviews.json"]
    end
    BrowserAgent --> WebTools
    ChatClient --> Http
    Pages --> Store
    WebTools --> Tools
    Http --> McpTools
    McpTools --> Tools
    McpTools -->|serves| McpApp
    Tools --> Store
    Store --> Data
```

The same picture as text:

```text
shared/products.json     seed catalog (29 products, 9 categories)
        |
shared/store.js          pure JS shop rules: search, stock, wishlist, cart, orders
        |
shared/tools/            one tool catalog ("web" and "mcp" profiles) and handlers
        |
        +-- frontend/storefront/   website (React) + WebMCP adapter (adds page navigation)
        +-- backend/mcp-server/    MCP adapter (adds a view snapshot to every result)
                |
                +-- frontend/mcp-app/   in-chat UI that renders those snapshots
```

Project layout:

```text
.
├── backend/mcp-server/      HTTP server, tool registration, actions
├── frontend/
│   ├── storefront/          website (Vite + React 19)
│   └── mcp-app/             MCP App (built into one self-contained HTML file)
├── shared/                  store rules, tool catalog, seed data, logger
├── docs/                    workshop prompts (WebMCP, MCP server, AEO demo)
└── scripts/                 one-off seed generator
```

## Tools

- Discover: `search_products` (returns one page of up to 10 short product summaries by default, max 50, with `total` and `has_more`; use `limit` and `offset` to page, and `get_product` for specs and FAQ), `get_product`, `check_availability`
- Compare and reviews: `compare_products` (2 to 4 products side by side: price range, stock, rating and every specification), `get_reviews` (average rating, how many gave each rating, and a page of reviews), `add_review` (a public review; refused if it contains an email address or phone number, and one review per author per product)
- Wishlist: `get_wishlist`, `add_to_wishlist`, `remove_from_wishlist`
- Cart: `get_cart`, `add_to_cart`, `set_cart_quantity`, `remove_from_cart`
- Buy: `place_order` (accepts an optional `idempotency_key`; repeating it returns the order already placed), `get_orders`
- MCP server only: `show_checkout`

The reviews in this demo are **fictional samples** (first names only) written for the project, and the website and MCP App say so. Products show a star rating, and `search_products` can sort by `rating`.

Safety rules are part of the tool descriptions and schemas. `place_order` must ask the user for every field, never invent details, and (on the MCP server) requires `confirmed: true` and is flagged destructive. There are no tools that edit products, stock or the catalog, and the MCP server never returns customer details.

## Models used

None. ShopChrem contains no model and calls no model API. It is the _tool provider_; the agent (for example ChatGPT or Claude) is whatever client you connect to it.

## Evaluation approach

- A search evaluation set of 15 questions (`shared/evaluation/`) scores pass rate, first-place rate and mean reciprocal rank. Run it with `npm run eval:search`; CI prints the report. It covers matching (filler words, plurals, synonyms), ranking and the AEO pair.
- A snapshot of the whole tool catalog (`shared/tools/toolCatalog.snapshot.json`) fails the tests when a tool's name, description or input schema changes by accident; after a deliberate change run `npm run update:tool-snapshot`. A contract test keeps the WebMCP and MCP tools in step.
- An **agent evaluation** (`npm run eval:agent`) gives a Claude model the 16 tools and 15 tasks (find stock, buy, refuse unsafe orders, answer from product data...) and grades the final shop state with plain checks, no second model. The default run is a free dry run with scripted agents. A live run costs real money, needs `--live` and a hard `--max-cost`, and uses `@anthropic-ai/sdk` (a dev dependency, used only by this script). Sign in with `ant auth login` or set `ANTHROPIC_API_KEY` (ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart).
- A discoverability report (`npm run eval:discoverability`) asks each product the questions a shopper would ask in its category (battery, fabric, pages...) and shows how often search finds it, next to its AEO score. It measures whether the product data answers common questions, by keyword.
- Scripted safety scenarios (`shared/evaluation/safetyScenarios.js`) replay tool-call sequences with no model involved, and check that unconfirmed or incomplete orders are refused, reviews with personal details are refused, comparisons need 2 to 4 real products, stock cannot be oversold, and customer details never reach the chat. They run as part of `npm test`.
- The **AEO score** page (footer link, or `#/aeo`) rates every product's description, specifications and FAQ from 0 to 100 and lists what is missing.
- **Browser tests** (`npm run test:e2e`, Playwright with headless Chromium) drive the website, the MCP App (through its preview host) and the WebMCP tools in a real browser: search, categories, reviews, compare, checkout, wishlist, phone-width layout and every WebMCP tool. They need `npx playwright install chromium` once, and they start the dev servers themselves.
- Unit tests (Node's built-in test runner) cover the shop rules, the tool catalog and the MCP actions, including the safety rules above.
- The AEO pair of smartwatches is a built-in evaluation of search quality: the well-described product should be returned for specific questions, the vague one should not.
- The docs include manual demo scripts to check agent behavior end to end.

## Run it

Requires Node 22.12 or newer.

```bash
npm install
npm run dev          # website at http://localhost:5173
npm test             # run the tests
npm run test:e2e     # browser tests (Playwright, headless Chromium)
npm run screenshots  # rewrite the README screenshots
npm run eval:search  # search quality report
npm run eval:discoverability  # which product questions search can answer
npm run eval:agent   # free dry run of the agent evaluation (live: add --live --max-cost <USD>)
npm run build        # build the website and the MCP App
npm run start:mcp    # MCP server at http://127.0.0.1:3001/mcp (build first)
npm run dev:mcp      # rebuild the MCP App and restart the server on change
npm run preview:mcp  # preview the MCP App without an MCP host
npm run format       # format all files with Prettier
```

Open the website with `?reset` (for example `http://localhost:5173/?reset`) or use **Reset demo data** in the footer to restore the seed data.

### Use the MCP server from a chat client

1. `npm run build:mcp`, then `npm run start:mcp`.
2. Expose port 3001 over HTTPS with a tunnel tool such as ngrok.
3. Add the HTTPS `/mcp` URL as a custom connector in your chat client.

Server settings (environment variables):

| Variable                    | Default     | What it does                                                                      |
| --------------------------- | ----------- | --------------------------------------------------------------------------------- |
| `MCP_HOST`                  | `127.0.0.1` | Address to listen on                                                              |
| `MCP_PORT`                  | `3001`      | Port to listen on                                                                 |
| `MCP_SESSION_TTL_MINUTES`   | `30`        | Idle minutes before a client session is dropped                                   |
| `MCP_MAX_SESSIONS`          | `100`       | Most client sessions open at once                                                 |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120`       | Requests per minute per address; `0` turns it off                                 |
| `MCP_ACCESS_TOKEN`          | none        | When set, requests must send `Authorization: Bearer <token>`                      |
| `MCP_DATA_FILE`             | none        | When set, one shared shop is saved in this file and survives restarts             |
| `MCP_METRICS`               | `on`        | Counters at `/metrics` (Prometheus text, or `?format=json`); `off` turns them off |

Requests that carry a browser `Origin` header are refused. By default every client session gets its own cart, orders and stock, and an idle session expires after the time limit. With `MCP_DATA_FILE`, all clients share one saved shop instead. The access token only helps with clients that can send an `Authorization` header, and the rate limit counts per network address, so clients behind one tunnel share a limit. Every request gets an `X-Request-Id`, and the server logs each request and each tool call (name, outcome, time and size, never the arguments).

### MCP prompts and resources

Besides the 16 tools, the MCP server offers:

- **Prompts** a chat client can show the user: `shop_assistant` (how to use the tools safely), `find_and_buy` (a guided flow for one item) and `aeo_walkthrough` (the AEO demonstration). Every tool a prompt names is checked by a test.
- **Resources** a client can attach without a tool call: `shopchrem://catalog` (categories, counts and price ranges) and `shopchrem://products/{id}` (one product with specs, FAQ and stock, read from that client's own shop).

Prompt and resource arguments can be **completed**: a client can ask for suggestions for the `item` of `find_and_buy` (product and category names that contain the typed text) and for the `{id}` in `shopchrem://products/{id}` (ids starting with the typed digits), read from that client's own shop.

### Metrics

`GET /metrics` returns in-memory counters in the Prometheus text format (add `?format=json` for JSON): requests by HTTP status, tool calls by tool and outcome, a latency histogram and result sizes per tool, open sessions and session events (opened, closed, expired, rejected), refused requests, uptime and memory. They hold no tool arguments or customer details and reset when the server restarts. When `MCP_ACCESS_TOKEN` is set, `/metrics` needs it too. Health checks and metrics requests are not counted as traffic.

Search also forgives filler words, plurals, a few synonyms and typos: "shoes for running" finds the sneakers, "earphones" finds the headphones, and "hedphones" or "smartwach gps" still find what you meant.

### Run the MCP server with Docker

```bash
cp .env.example .env     # then edit .env: set MCP_ACCESS_TOKEN, and MCP_DATA_FILE=/data/shop.json to keep orders
docker compose up --build
```

The server is then at `http://127.0.0.1:3001/mcp` on this machine only (the port is published on the loopback address). The image builds the MCP App, installs only the server's dependencies (about 30 MB), runs as an unprivileged user with a read-only file system, and reports its health through `/health`. Put an HTTPS tunnel in front of it to reach it from a chat client, and set `MCP_ACCESS_TOKEN` first. Without Compose: `docker build -t shopchrem-mcp .` then `docker run --rm -p 127.0.0.1:3001:3001 shopchrem-mcp`. The website needs no container: `npm run build` produces static files in `dist/storefront`.

### Use WebMCP

Open the website in a browser that exposes `document.modelContext` or `navigator.modelContext`. The footer shows **WebMCP: N tools live** when the tools were accepted, or **not detected** otherwise. Without WebMCP you can still call any tool from the browser console:

```js
await storefrontTools.search_products({ query: 'headphones' })
```

Plain Chrome needs the `chrome://flags/#enable-webmcp-testing` flag and a relaunch. Availability in other browsers and chat products changes over time, so check the vendor's current documentation.

## Continuous integration

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push to `main` and on pull requests, in two jobs. A separate dependency audit job runs `npm audit` (any known problem in the server's own dependencies fails the run; only high or critical problems in the build and test tools do). Dependabot (`.github/dependabot.yml`) opens weekly update pull requests. The main job installs dependencies with `npm ci`, then checks formatting, runs the tests and builds both apps, and confirms the MCP App is a single file. Run the same checks locally with `npm run format:check`, `npm test` and `npm run build`.

## Security

See [SECURITY.md](SECURITY.md) for how to report a problem, what the server already does to protect itself, and the known limits (for example, no authentication unless you set `MCP_ACCESS_TOKEN`).

## Deployment

ShopChrem is a demo and is not hardened for production. The storefront builds to static files in `dist/storefront` and can be hosted on any static host. The MCP server is a single Node process with in-memory state, so every client of the process shares one shop and data resets on restart.

## Data and photos

The website stores data in the browser under the key `shopchrem:v2`, per origin (host and port). Product photos are free-to-use [Unsplash](https://unsplash.com) images loaded by URL, so an internet connection is needed. A neutral placeholder is shown if a photo fails to load.

## Tech stack

React 19, Vite 6, lucide-react, Poppins (`@fontsource/poppins`), `@modelcontextprotocol/sdk`, `@modelcontextprotocol/ext-apps`, Zod, Node 22.12+. Prettier is the only dev tool for formatting.

## Workshop material

The `docs/` folder holds staged prompts used in a workshop to build the WebMCP layer, the MCP server and the AEO demo. They describe the original single-folder layout, so file paths in them differ from this repository.
