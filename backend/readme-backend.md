# Backend

A single Node process, `mcp-server/`, that exposes the shop to MCP clients (for example ChatGPT or Claude). It has no database and no external services.

## Files

- `mcp-server/index.js` HTTP entry point: `GET /health`, `POST /mcp`, everything else is refused
- `mcp-server/index.js` reads the settings and starts listening
- `mcp-server/httpServer.js` routing, safety checks and per-client sessions
- `mcp-server/settings.js` reads and checks the environment settings
- `mcp-server/metrics.js` the in-memory counters behind `/metrics`
- `mcp-server/rateLimiter.js` and `mcp-server/requestContext.js` the per-address request limit and the request id carried into tool logs
- `mcp-server/fileStorage.js` the optional file that keeps the shop across restarts
- `mcp-server/prompts.js` the ready-made prompts the server offers
- `mcp-server/resources.js` the catalog and product resources
- `mcp-server/sessions.js` tracks open sessions, their idle time and the session limit
- `mcp-server/agentView.js` builds the short text the model reads from each result
- `mcp-server/server.js` registers the shared tool catalog and the store UI resource with the MCP SDK
- `mcp-server/actions.js` runs a shared handler, returns a snapshot for the MCP App, and turns errors into `isError` results

## Behavior

- Streamable HTTP with sessions: a client sends `initialize`, gets an `Mcp-Session-Id` header, and sends it on every later request. Each session has its own in-memory shop (cart, orders, stock). A restart resets everything.
- A session ends when the client sends DELETE or after it has been idle for `MCP_SESSION_TTL_MINUTES`. A missing or expired session gets 404, so the client starts a new one. When `MCP_MAX_SESSIONS` are open, new sessions get 503.
- Requests with a browser `Origin` header get 403, request bodies over 1 MB get 413, and methods other than POST and DELETE on `/mcp` get 405.
- Each result has two parts: structured data with everything the MCP App needs, and a short text for the model without picture links, category lists or unrelated cart data.
- `place_order` needs `confirmed: true`, and customer details are never returned to the chat.
- The server reads `dist/mcp-app/index.html` at startup and exits with a clear message if it is missing.

- Every request gets an `X-Request-Id` header and a log line (`req <id> POST /mcp tools/call:<tool> <status> <ms>`); each tool call adds a line with the same id (name, ok or error, time and result size). Arguments, customer details and the token are never logged.
- `place_order` accepts an optional `idempotency_key` (8 to 64 letters, digits, `-` or `_`). Repeating a request with the same key returns the original order marked `replayed: true`, with no second order and no second stock change.
- Besides tools, the server offers three prompts (`shop_assistant`, `find_and_buy`, `aeo_walkthrough`) and resources: `shopchrem://catalog` and `shopchrem://products/{id}`, read from the session's own shop. A prompt's `item` argument is limited to 100 characters.
- Three tools were added for comparison and reviews: `compare_products`, `get_reviews` and `add_review`. Their results have their own MCP App views (`compare`, `reviews`); the text the model reads for a reviews result leaves out the product header the app needs.
- `GET /metrics` shows counters in the Prometheus text format (`?format=json` for JSON): requests by status, tool calls by tool and outcome, latency and result size per tool, open sessions and session events, refused requests, uptime and memory. No arguments or customer details are kept. It needs the access token when one is set, answers 404 when `MCP_METRICS=off`, and health and metrics requests are not counted.
- Prompt arguments and the `shopchrem://products/{id}` resource support completion: the server suggests product and category names for `find_and_buy` and product ids for the resource, from the session's own shop.
- Shutdown on SIGINT or SIGTERM closes open sessions and exits with code 0.

## Settings

| Variable                    | Default     | Meaning                                                                                                                             |
| --------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `MCP_HOST`                  | `127.0.0.1` | Address to bind. `0.0.0.0` exposes the server to the network.                                                                       |
| `MCP_PORT`                  | `3001`      | Port to listen on.                                                                                                                  |
| `MCP_SESSION_TTL_MINUTES`   | `30`        | Minutes of inactivity before a session is dropped.                                                                                  |
| `MCP_MAX_SESSIONS`          | `100`       | Most sessions open at once.                                                                                                         |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120`       | Requests per minute per address. `0` turns it off. Over the limit gets 429 with `Retry-After`.                                      |
| `MCP_ACCESS_TOKEN`          | none        | When set, `/mcp` needs `Authorization: Bearer <token>` (401 otherwise). `/health` stays open. The token is never logged.            |
| `MCP_METRICS`               | `on`        | `/metrics` counters. `off` turns them off.                                                                                          |
| `MCP_DATA_FILE`             | none        | Path of a file. When set, every client shares one shop that is saved after each change, and the file is readable by its owner only. |

A bad number falls back to the default and logs a warning. Never commit a token or a data file.

## Run (from the project root)

```bash
npm run build:mcp   # builds the MCP App first
npm run start:mcp   # http://127.0.0.1:3001/mcp
npm test            # includes backend/mcp-server/actions.test.js
```

Authentication is off unless you set `MCP_ACCESS_TOKEN`, so do not expose this server publicly without it. A token only helps with clients that can send an `Authorization` header.

Shop rules and the tool catalog live in `shared/`, not here. The backend has no separate requirements file; dependencies are in the root `package.json`.
