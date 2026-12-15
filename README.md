# dsh-plugins

Monorepo for standalone `dsh-*-plus` DeepSeek Harness (DSH) LLM plugins and their shared compatibility/wire foundation.

## Packages

| Directory | npm Package | Purpose |
| --- | --- | --- |
| `packages/plugin-kit` | `@yumusb/dsh-plugin-kit` | Shared DSH host compat layer, `@earendil-works/pi-ai` wire adapter helpers, host/bundle helpers, and manifest assertions |
| `packages/commandcode-plus` | `dsh-commandcode-plus` | Standalone Command Code LlmAdapter (Provider API + Alpha CLI transport + plan usage widget) |
| `packages/opencode-go-plus` | `dsh-opencode-go-plus` | Standalone OpenCode GO LlmAdapter (per-model wire protocol + plan usage widget) |
| `packages/opendesign-plus` | `dsh-opendesign-plus` | Standalone OpenDesign LlmAdapter (live catalog + device sign-in + quota/reset cards) |

## Daily Workflow

```bash
# Install workspace dependencies
pnpm install

# Run tests across plugin-kit and all plugins
pnpm test

# Verify npm tarballs (rewritten workspace:* deps + required bundle/locale/assets files)
pnpm pack:check
```

### When DSH introduces a breaking host change

1. Fix the compatibility shim or wire/adapter helper once in `packages/plugin-kit`.
2. Run `pnpm test` at the repo root to verify all plugins immediately against the workspace-linked `@yumusb/dsh-plugin-kit`.
3. Record a changeset (`pnpm changeset`) and push to `main`; the Release workflow opens/updates the Version Packages PR and publishes updated packages via npm Trusted Publishing (OIDC).

### Adding a new plugin

Create `packages/<plugin-name>` with `"@yumusb/dsh-plugin-kit": "workspace:^"`, re-export `@yumusb/dsh-plugin-kit/compat` and `@yumusb/dsh-plugin-kit/pi-wire`, and add a `plugin-metadata.test.js` calling `assertDshPluginManifest` from `@yumusb/dsh-plugin-kit/testing`.
