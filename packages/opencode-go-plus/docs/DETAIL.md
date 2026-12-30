> Unofficial community plugin. Not affiliated with or endorsed by OpenCode.

## Features

- **Standalone `opencode-go-plus` route**: appears as **OpenCode GO Plus** in the model picker without changing `llm-pi-ai`; duplicate OpenCode GO routes can be detected and removed from the card.
- **Browser account sign-in with relay fallback**: authorizes through OpenCode Console device flow, stores and refreshes tokens automatically, supports workspace selection for multi-workspace accounts, and signs out with token revocation. Custom relay URLs use an API-key field instead.
- **Per-model wire protocols**: uses live `models.dev` metadata to call each model over `openai-completions`, `anthropic-messages`, or `openai-responses` and sends the `x-opencode-session` header.
- **Model availability check and catalog refresh**: probes every enabled model with zero-token validation requests, lets you remove models the provider no longer serves, and can sync the full live catalog with `/opencode-go-plus-refresh`.
- **Quota sidebar and commands**: shows rolling 5-hour, weekly, and monthly usage in the sidebar and settings card, with `/opencode-go-plus-usage` for a quick breakdown.

## Quick start

1. Open **Settings → Plugins → OpenCode GO Plus**.
2. Click **Sign in to OpenCode** and approve the device code in your browser. Multi-workspace accounts ask which workspace to bill. For a third-party relay, enter its gateway URL and API key instead.
3. Use **Test connection** to validate the current credential and protocol connectivity.
4. Search, filter by enabled state or image support, select models, and click **Enable selected**.

## Sidebar usage

- Controlled by **Show plan usage in the sidebar**. Turning it off hides the card preview and sidebar widget immediately and stops background polling.
- The expanded widget shows rolling, weekly, and monthly usage rows with reset countdowns, using percentage-used wording. The collapsed rail shows the monthly used percentage, or `GO` before data is available.
- The card and sidebar share cached quota reads; logout clears cached usage and the widget.

## Configuration

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opencode-go-plus` | Route key in the DSH model picker |
| `baseURL` | `https://opencode.ai/zen/go` | Official gateway URL or custom relay URL |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | API-key credential reference for legacy or custom-relay use |
| `modelSource` | `catalog` | `catalog` serves the catalog when `models` is empty; `selected` serves checked models |
| `showUsage` | `true` | Control sidebar usage and background polling |

## Notes

- OpenCode GO Plus is configured in the plugin card, not on **Settings → Models**.
- Account OAuth tokens are sent only to `https://opencode.ai`; custom relay URLs never receive them. Use an API key when pointing at a custom relay.
- If duplicate models appear in the picker, remove the extra route from the warning shown in the card. If the default model still points at the old route, change it first.
- The approval page may label this plugin as an unknown OAuth client because it registers its own client; verify the device code before approving.
- Requires DSH `>=0.1.0-rc.8 <0.5.0-0` (verified through `0.4.0-rc.1`) and Node.js `>=22.19.0`.
