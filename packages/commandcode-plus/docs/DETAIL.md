> Unofficial community plugin. Not affiliated with or endorsed by Command Code.

## Features

- **Standalone `commandcode-plus` route**: appears as **Command Code Plus** in the model picker without changing `llm-pi-ai`; duplicate routes can be detected and removed from the card.
- **Browser sign-in and API-key fallback**: saves the key through the Command Code Studio browser callback, or accepts a manually entered `CMD_API_KEY`.
- **Per-model wire protocols**: automatically uses `openai-completions`, `anthropic-messages`, or `openai-responses` from the live catalog over one gateway base URL.
- **Provider and alpha channels**: `provider` is the normal API for GOAT, Pro, Max, Provider, and Team plans. Go plans without Provider API access can try the experimental `alpha` CLI transport.
- **Live catalog and plan gating**: merges the live gateway directory with `models.dev`, labels plan requirements, and hides models unavailable to the current account by default.
- **Quota sidebar and commands**: shows rolling, weekly, and monthly usage as used percentages, with reset countdowns, inline card preview, and `/commandcode-plus-usage` / `/commandcode-plus-refresh`.

## Quick start

1. Open **Settings → Plugins → Command Code Plus**.
2. Click **Sign in with Command Code** and approve in your browser, or paste an API key and save.
3. Pick the channel that matches your plan, then click **Save** and **Test connection**.
4. Search or filter the model list, select the models to serve, and click **Enable selected**.

## Sidebar usage

- Controlled by **Show plan usage in the sidebar**. Turning it off hides both the card preview and sidebar widget and stops background polling.
- The expanded widget shows each quota window, reset countdowns, local reset time on hover, and a refresh action. The collapsed rail shows the monthly percentage or `CC` before data is available.
- Quota results are cached host-side for 60 seconds. Background polling reuses the cache; a manual refresh or usage command bypasses it. Credentials stay in the DSH `credentials` service and are never shown in the card.

## Configuration

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `commandcode-plus` | Route key in the DSH model picker |
| `baseURL` | `https://api.commandcode.ai/provider/v1` | Command Code gateway base URL |
| `apiKeyEnv` | `CMD_API_KEY` | Credential reference name in DSH |
| `channel` | `provider` | `provider` (official API) or `alpha` (experimental CLI transport) |
| `alphaVersion` | `1.53.1` | `x-command-code-version` header sent on the alpha channel |
| `modelSource` | `catalog` | `catalog` serves all available models when `models` is empty; `selected` serves checked models |
| `hideUnavailableModels` | `true` | Hide models above the current plan tier by default |
| `showUsage` | `true` | Control sidebar usage and background polling |

## Notes

- The provider is configured here, not in **Settings → Models**; the chat model picker reads the adapter route directly.
- A `403 upgrade_required` on the provider channel usually means the plan needs `alpha` or an upgrade. The alpha endpoint is undocumented and may change without notice.
- If no models appear, check whether `modelSource` is `selected` with an empty selection, or run `/commandcode-plus-refresh`.
- Requires DSH `>=0.1.0-rc.8 <0.5.0-0` (verified through `0.4.0-rc.1`) and Node.js `>=22.19.0`.
