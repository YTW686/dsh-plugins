# dsh-opencode-go-plus

English | [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/README.zh.md) · [![npm](https://img.shields.io/npm/v/dsh-opencode-go-plus)](https://www.npmjs.com/package/dsh-opencode-go-plus)

A standalone **OpenCode GO** LLM provider plugin for **DeepSeek Harness (DSH)**. It reads OpenCode's live `models.dev` catalog and per-model wire protocols dynamically instead of relying on package-bundled snapshots, supports **OpenCode Console browser OAuth device sign-in** (with automatic token refresh and workspace selection) as well as custom relay API keys, and displays live quota bars in the sidebar.

> Unofficial community plugin. Not affiliated with or endorsed by OpenCode.

## Features

- **Standalone `opencode-go-plus` route**: Shows as **OpenCode GO Plus** without touching `llm-pi-ai`, and detects duplicate OpenCode GO routes with one-click cleanup.
- **Browser OAuth sign-in + custom relay fallback**: Sign in via OpenCode Console device authorization (with automatic token refresh and Sign out revocation), or enter a custom gateway URL with an API key.
- **Per-model wire protocols**: Routes each model over its own wire (`openai-completions`, `anthropic-messages`, or `openai-responses`) from one route, and passes `x-opencode-session` natively without patching DSH files.
- **Model availability check**: Probes every enabled model with a zero-token empty request and lets you drop retired/unavailable models in one click.
- **Sidebar plan usage widget**: Displays rolling (5h), weekly, and monthly quota bars with reset countdowns, plus `/opencode-go-plus-usage` and `/opencode-go-plus-refresh` chat commands.

## Installation

Requires DSH `0.1.0-rc.8` – `0.4.x` (verified on `0.4.0-rc.1`) and Node.js ≥ 22.19.0.

```bash
# DSH CLI (Desktop or Web)
dsh plugin --profile desktop add dsh-opencode-go-plus
dsh plugin --profile web add dsh-opencode-go-plus

# Or npm CLI (custom DSH setups)
npm install dsh-opencode-go-plus
```

Restart DSH after installation so the plugin card and sidebar widget load.

## Quick Start

1. Open **Settings → Plugins → OpenCode GO Plus**.
2. Click **Sign in to OpenCode**, approve the device code in OpenCode Console (and pick a billing workspace if prompted). If using a custom relay URL, enter the gateway URL and API key instead.
3. Click **Test connection** to verify each wire protocol against your current credential.
4. Search, filter, check models in the picker, and click **Enable selected** (or run `/opencode-go-plus-refresh` in chat).

## Plan usage & commands

- **Sidebar widget**: When **Show plan usage in the sidebar** is enabled, shows rolling (5h), weekly, and monthly quota bars in wide mode and the monthly percentage badge (`GO` before load/on error) in collapsed mode. Turning the switch off hides the widget immediately and stops background polling.
- **Settings card**: Shows the same rolling / weekly / monthly quota preview inline with a **Refresh usage** button; turning the switch off hides both the card preview and the sidebar widget.
- **Chat commands**:
  - `/opencode-go-plus-usage` — print rolling, weekly, and monthly quota windows in chat.
  - `/opencode-go-plus-refresh` — sync the live gateway model list into settings.

## Configuration

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opencode-go-plus` | Route key in the DSH model picker |
| `baseURL` | `https://opencode.ai/zen/go` | Official gateway or custom relay URL |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | Legacy API key credential reference (used for custom relays or fallback) |
| `modelSource` | `catalog` | `catalog` serves the live catalog while `models` is empty; `selected` serves only checked `models` |
| `showUsage` | `true` | Toggle the sidebar quota widget and background polling |

## DSH compatibility

One package supports both DSH configuration generations (`engines.dsh: ">=0.1.0-rc.8 <0.5.0-0"`, Node.js ≥ 22.19.0):

| DSH host | Configuration behavior |
| --- | --- |
| Legacy Settings (`0.1.0-rc.8` through `0.1.6-alpha.2`) | Uses `settings.register()` / `installSection()` / `update()` and renders via `settings.plugin.item`. |
| Loader Config (`0.1.7-alpha.1`, `0.1.7-alpha.2`, and `0.2.x` / `0.3.x` / `0.4.x`, verified on `0.2.1-rc.2`, `0.3.x`, and `0.4.0-rc.1`) | Reads Loader Config, persists edits through `configEditor`, uses host `credentials` (`grant` / secret store), and renders via `plugins.bundle.config` on React 19. |

Cross-version compatibility shims live in [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit).

## Troubleshooting

- **Missing from Settings → Models**: Intentional — configure this plugin in **Settings → Plugins → OpenCode GO Plus**. The chat picker reads registered adapters directly.
- **Duplicate models in the picker**: Open the plugin card and click **Delete `opencode-go`** in the duplicate-routes section (first point the default model away from the duplicate route if selected).
- **Signed in, but custom gateway URL fails OAuth**: Account OAuth tokens are only sent to `https://opencode.ai`; switch back to the official URL or configure a legacy API key for a custom relay.

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opencode-go-plus/LICENSE)
