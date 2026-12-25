# dsh-plugins

Standalone `dsh-*-plus` LLM plugins for **DeepSeek Harness (DSH)** and their shared compatibility/wire foundation [`@yumusb/dsh-plugin-kit`](https://github.com/yumusb/dsh-plugins/tree/main/packages/plugin-kit#readme).

Unlike DSH's built-in `llm-pi-ai` routes (which read frozen package-bundled model lists and lock an entire route to one wire protocol), every `dsh-*-plus` plugin owns its route outright, resolves each model's wire protocol dynamically, stays live-synced with upstream catalogs, and includes built-in sidebar quota widgets and browser sign-in flows.

## Plugins at a Glance

| Plugin | Authentication | Wire Protocols | Sidebar Usage Widget | Chat Commands | Documentation |
| --- | --- | --- | --- | --- | --- |
| [`dsh-commandcode-plus`](https://www.npmjs.com/package/dsh-commandcode-plus) | Command Code Studio browser sign-in + API key | Provider API (Chat Completions, Anthropic Messages, Responses) + Alpha CLI channel | Rolling / 7d / monthly bars | `/commandcode-plus-refresh`, `/commandcode-plus-usage` | [EN](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/README.md) · [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/README.zh.md) |
| [`dsh-opencode-go-plus`](https://www.npmjs.com/package/dsh-opencode-go-plus) | OpenCode Console OAuth device flow (multi-workspace) + legacy key | Chat Completions, Anthropic Messages, Responses | Rolling (5h) / weekly / monthly bars | `/opencode-go-plus-refresh`, `/opencode-go-plus-usage` | [EN](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/README.md) · [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/README.zh.md) |
| [`dsh-opendesign-plus`](https://www.npmjs.com/package/dsh-opendesign-plus) | OpenDesign device sign-in (control + runtime keys) | Chat Completions, Anthropic Messages, Responses | Rolling windows + 1-click reset cards | `/opendesign-plus-refresh`, `/opendesign-plus-usage` | [EN](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.md) · [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.zh.md) |

Supported DSH host range: `>=0.1.0-rc.8 <0.5.0-0` for `dsh-opendesign-plus` (includes DSH 0.4.0-alpha.1); `>=0.1.0-rc.8 <0.4.0-0` for `dsh-commandcode-plus` and `dsh-opencode-go-plus`. Node.js ≥ 22.19.0.

## Quick Install

Install any plugin via DSH UI (**Settings → Plugins → Add plugin**) or DSH CLI:

```bash
# Command Code Plus
dsh plugin --profile desktop add dsh-commandcode-plus

# OpenCode GO Plus
dsh plugin --profile desktop add dsh-opencode-go-plus

# OpenDesign Plus
dsh plugin --profile desktop add dsh-opendesign-plus
```

Restart DSH after installation so the plugin bundle and sidebar widget load.

## Workspace Packages

| Directory | npm Package | Purpose |
| --- | --- | --- |
| `packages/plugin-kit` | [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) | Shared DSH host compat layer, `config-schema`, `catalog`, `modelsdev`, `adapter-helpers`, `pi-wire`, `host-helpers`, the settings-card and sidebar-widget theme, and `testing` |
| `packages/commandcode-plus` | [`dsh-commandcode-plus`](https://www.npmjs.com/package/dsh-commandcode-plus) | Standalone Command Code adapter |
| `packages/opencode-go-plus` | [`dsh-opencode-go-plus`](https://www.npmjs.com/package/dsh-opencode-go-plus) | Standalone OpenCode GO adapter |
| `packages/opendesign-plus` | [`dsh-opendesign-plus`](https://www.npmjs.com/package/dsh-opendesign-plus) | Standalone OpenDesign adapter |

## Development & Release Workflow

```bash
# Install workspace dependencies
pnpm install

# Run tests across plugin-kit and all plugins
pnpm test

# Verify npm tarballs (rewritten workspace:* deps + required bundle/locale/assets files)
pnpm pack:check

# Refresh the embedded settings-card and sidebar-widget CSS in all three client bundles
pnpm sync:ui
```

- When DSH changes a host interface, fix the shim once in `packages/plugin-kit` and run `pnpm test` across all plugins.
- All three plugin settings cards share one layout contract (Account → Connection → Usage → Models) and one stylesheet source in `packages/plugin-kit/lib/client-theme.js`; the sidebar usage widgets share a second generated layout from the same file. Edit it there and run `pnpm sync:ui` instead of changing generated CSS in a client bundle.
- Release management uses Changesets (`pnpm changeset`) and GitHub Actions OIDC Trusted Publishing (`release.yml`). See [docs/RELEASE.md](https://github.com/yumusb/dsh-plugins/blob/main/docs/RELEASE.md).

## License

MIT
