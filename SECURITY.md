# Security policy

ShopChrem is a **demo project** that shows how a website can be made usable by AI agents. It has no real payments, no real customers and no production deployment, but it does run a network server (the MCP server), so problems in it are still worth reporting.

## Reporting a problem

Please report a suspected vulnerability **privately**, not in a public issue:

1. Open the repository on GitHub and choose the **Security** tab.
2. Choose **Report a vulnerability** and describe what you found.

If that option is not shown, open a public issue that says only that you have a security report and asks for a private way to send it. Do not put details, exploits or any personal data in the issue.

Useful things to include: which part is affected (the MCP server, the website or a dependency), the steps to reproduce it, what you expected and what happened, and the versions involved (`node --version`, and the commit or release).

This is a personal project, so there is no guaranteed response time. Reports are read and answered on a best-effort basis, and a fix is usually a commit to the main branch.

## What is covered

Only the latest code on the `main` branch is supported. In scope: the MCP server (`backend/`), the website and MCP App (`frontend/`), the shared shop rules (`shared/`), the Docker files, and the GitHub Actions workflow.

## What the project already does

- The MCP server refuses requests that carry a browser `Origin` header, limits request bodies to 1 MB, limits requests per minute per address, and can require a bearer token (`MCP_ACCESS_TOKEN`, compared in constant time and never logged).
- Every client session has its own shop in memory, sessions expire when idle, and the number of open sessions is capped.
- Orders need an explicit confirmation, customer details are never returned to the chat, and logs and metrics contain no tool arguments or customer details.
- Reviews refuse email addresses and phone numbers.
- The Docker image runs as an unprivileged user with a read-only file system, and the compose file publishes the port on the loopback address only.
- A CI job runs `npm audit` on every push, and Dependabot opens weekly update pull requests.

## Known limits, not vulnerabilities

- **No authentication unless you set `MCP_ACCESS_TOKEN`.** Without it, anyone who can reach the server can use every tool. By default it listens on the loopback address only. Do not expose it publicly without the token and HTTPS.
- **No login on the website or for reviews.** An author is only a typed name.
- **The demo data is fictional.** The reviews, products, prices and customer names are made up, and the photos come from Unsplash.
- **State is in memory (or one local file).** A restart resets it unless `MCP_DATA_FILE` is set.

If you are unsure whether something is a limit or a vulnerability, report it anyway.
