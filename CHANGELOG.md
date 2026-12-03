# Changelog

## Unreleased

- Credential: **Server URL** is now **Server URLs** and takes one URL per line; credentials saved with a single URL keep it. The node fails over to the next URL when a server cannot be reached, times out, resets the connection or answers 503.
- Credential: the client certificate can be given as a Base64 `.pfx` (**Certificate Format**); **Private Key Passphrase** is now **Passphrase** and also unlocks the `.pfx`.
- Credential test now lists databases with the client certificate attached, so a wrong, unknown or missing certificate fails the test. It replaces the unauthenticated `/build/version` check, which secured servers answer with 403.
- Errors explain RavenDB's certificate failures and tell users of n8n older than 2.19 to upgrade, instead of a bare 403 or TLS error. RavenDB error messages and exception types are kept.
- Tests: unit tests (Vitest), contract tests for every RavenDB REST endpoint the node uses or will use, and end-to-end tests that run the packaged node in n8n against a secured RavenDB in Docker. CI runs them against n8n 2.19.0 and the latest n8n.
- Verified in full n8n instances: mTLS works on n8n 2.19.0 and 3.4.2 and fails on 2.18.0. README requirements now say n8n 2.19 or later.
- Repository transferred to the RavenDB organization; status banner and URLs updated; license holder RavenDB.
- Document/Query responses are unwrapped (one item per RavenDB result).
- JSON-string parameters are parsed; Database Name and Document ID are validated.
- CI/publish workflows: restored stripped GitHub expressions.
- Verified live against RavenDB 7.2.2 (Docker): Get/Put/Delete/Query unsecured and over mTLS (with and without key passphrase), using n8n's HTTP client from `@n8n/backend-network`; not run in a full n8n instance.
- Documented that mTLS needs n8n-core >= 2.19.0 (older versions drop `agentOptions`).
- README: removed npm badge; documented that the package is not yet on npm.

## 0.1.0 (not yet published to npm)

- Initial version: `RavenDB` node with `Document` (Get, Create or Update,
  Delete) and `Query` (Run Query / RQL) resources.
- `RavenDB API` credential, with optional client-certificate (mTLS)
  authentication.
