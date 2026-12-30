# dsh-commandcode-plus

English | [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/README.zh.md) · [![npm](https://img.shields.io/npm/v/dsh-commandcode-plus)](https://www.npmjs.com/package/dsh-commandcode-plus)

A standalone [Command Code](https://commandcode.ai) LLM provider plugin for **DeepSeek Harness (DSH)**. It reads the live model catalog and per-model wire protocols directly from Command Code, supports both the Provider API and the Alpha CLI channel, authenticates via **Command Code Studio browser sign-in** (or API key), and shows your live quota in the sidebar.

> Unofficial community plugin. Not affiliated with, endorsed by, or supported by Command Code.

## Features

- **Standalone `commandcode-plus` route**: Shows as **Command Code Plus** in the model picker without editing `llm-pi-ai` (coexists side-by-side and detects duplicate routes with one-click cleanup).
- **Browser sign-in + API key fallback**: Sign in through Command Code Studio on a temporary loopback callback, or paste a `CMD_API_KEY` directly on the card.
- **Per-model wire protocols**: Sends each model over the protocol its live catalog declares (`openai-completions`, `anthropic-messages`, or `openai-responses`) on one base URL.
- **Two channels (`provider` / `alpha`)**: Use `provider` for Provider / GOAT / Pro / Max / Team plans, or switch to `alpha` (`/alpha/generate`, experimental) for Go plans without Provider API access.
- **Live catalog & plan filtering**: Merges Command Code's live catalog (`GET /provider/v1/models?view=client`) with `models.dev`, surfaces plan requirements (`minimumPlan`), and hides unreachable models by default.

## Installation

Requires DSH `0.1.0-rc.8` – `0.4.x` (verified on `0.4.0-rc.1`) and Node.js ≥ 22.19.0.

```bash
# DSH CLI (Desktop or Web)
dsh plugin --profile desktop add dsh-commandcode-plus
dsh plugin --profile web add dsh-commandcode-plus

# Or npm CLI (custom DSH setups)
npm install dsh-commandcode-plus
```

Restart DSH after installing for the plugin card and sidebar widget to load.

## Quick Start

1. Open **Settings → Plugins → Command Code Plus**.
2. Click **Sign in to Command Code** to approve access in Command Code Studio (or paste your `API key` directly and click **Save**).
3. Choose your channel (`provider` for Provider API plans; `alpha` for Go plans if needed) and click **Save** / **Test connection**.
4. Pick the models you want from the searchable/filterable list and click **Enable selected**.

## Plan usage widget (sidebar)

When **Show plan usage in the sidebar** is enabled:

- **Expanded sidebar**: Displays usage bars (`Rolling`, `7-day` / `Weekly`, `Monthly`) with reset countdowns, hovered local reset timestamps, and a manual **Refresh** button.
- **Collapsed sidebar rail**: Shows a compact monthly percentage badge (or `CC` before load / on error) with full breakdown in its tooltip.
- **Settings card**: Shows the same monthly and rolling-window progress preview inline with a **Refresh usage** button; turning the switch off hides both the card preview and the sidebar widget.
- **Chat command**: Run `/commandcode-plus-usage` in any conversation to print your current quota windows, or `/commandcode-plus-refresh` to sync the full live model list.
- **Privacy & caching**: Credentials stay in DSH `credentials`; quota responses are cached 60 s host-side (plain `GET` hits cache; a forced refresh via `?force=1` or `POST` bypasses it). Turning the switch off hides the widget immediately and stops all background polling.

## Configuration

Settings live in **Settings → Plugins → Command Code Plus** or `~/.dsh/settings.yaml` under `dsh-commandcode-plus`:

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `commandcode-plus` | Route key in the DSH model picker |
| `baseURL` | `https://api.commandcode.ai/provider/v1` | Command Code gateway base URL |
| `apiKeyEnv` | `CMD_API_KEY` | DSH credential reference holding the signed-in / pasted API key |
| `channel` | `provider` | `provider` (Provider API) or `alpha` (experimental `/alpha/generate`) |
| `alphaVersion` | `1.53.1` | `x-command-code-version` header used by `alpha` |
| `modelSource` | `catalog` | `catalog` serves all available models while `models` is empty; `selected` serves only checked `models` |
| `hideUnavailableModels` | `true` | Hide models gated above the signed-in account's plan |
| `showUsage` | `true` | Toggle the sidebar usage widget and background quota polling |

## DSH compatibility

One package supports both DSH configuration generations (`engines.dsh: ">=0.1.0-rc.8 <0.5.0-0"`, Node.js ≥ 22.19.0):

| DSH host | Behavior |
| --- | --- |
| Legacy Settings (`0.1.0-rc.8` through `0.1.6-alpha.2`) | Uses `settings.register()` / `installSection()` / `update()` and renders via `settings.plugin.item`. |
| Loader Config (`0.1.7` through `0.4.x`, verified on `0.2.1-rc.2`, `0.3.x`, and `0.4.0-rc.1`) | Reads Loader Config, persists edits through `configEditor`, uses host `credentials` (`grant` / secret store), and renders via `plugins.bundle.config` on React 19. |

Local compatibility fallbacks in [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit) keep credential validation, tool call IDs, image target sizing (`maxImageBytes` / `imageTargetBytes`), and React 19 compatibility working identically across all supported hosts.

## Troubleshooting

- **Missing from Settings → Models**: Intentional — DSH's Models page only renders `llm-deepseek` and `llm-pi-ai` schemas. Configure everything on the plugin card; the chat model picker reads registered adapters directly.
- **`403 upgrade_required`**: Your plan is Go without Provider API access. Switch `channel` to `alpha` on the card (experimental) or upgrade to a plan with Provider API access.
- **`403` policy/region error**: Surfaced verbatim instead of being masked as an invalid API key; follow any opt-in link returned upstream.
- **No models listed**: Check whether `modelSource` is `selected` with an empty list; click **Enable selected** or run `/commandcode-plus-refresh`.

## Disclaimer

This is an unofficial community plugin. "Command Code" refers only to the upstream service. The experimental `alpha` transport is undocumented and subject to upstream changes; use at your own risk. Provided "as is", without warranty.

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/commandcode-plus/LICENSE)
