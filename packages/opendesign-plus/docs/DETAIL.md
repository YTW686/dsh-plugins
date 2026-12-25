> Unofficial community plugin. Not affiliated with or endorsed by OpenDesign.

## Features

- **Standalone `opendesign-plus` route**: appears as **OpenDesign Plus** in the model picker without changing `llm-pi-ai`.
- **Browser device sign-in**: authorize in the browser once; the plugin stores the control and runtime keys in DSH credentials. Sign out clears both credentials and cached account data.
- **Multi-account pool**: one route serves several signed-in accounts. Each has its own credential refs, gateway catalog, quota cache, and reset-card pending record. The legacy single account is migrated as `legacy` without re-login. Auto mode follows list priority with sticky sessions, skips exhausted/cooling-down accounts and models absent from that plan's catalog, and fails over only before the first output chunk. Manual mode pins one account with no failover. Reset cards always require an explicit account and confirmation.
- **Live catalog and three wire protocols**: reads models, context/output limits, modalities, and pricing tiers from the gateway. Each model is called over Chat Completions, Responses, or Anthropic Messages as appropriate.
- **Sidebar quota and reset cards**: shows rolling 5-hour and 7-day windows as **used percentages** (with remaining credits as detail), plus reset-card count, nearest expiry, and inline confirmed use. The collapsed rail and settings card stay in sync.
- **Model availability check**: probes enabled models with zero-token validation requests and offers one-click removal for models the provider no longer serves.
- **Dated snapshot clarity & media filtering**: classifies non-text models directly from gateway `output_modalities`, inherits credit multipliers and plan tiers for dated snapshot IDs from their base model in `plans.json`, deduplicates colliding floating display names (so e.g. `deepseek-v4.1-flash` and `-1214` / `-1017` / `-1217` stay distinct everywhere), shows full IDs across multi-version families, and labels dated versions neutrally as **Date snapshot**.
- **Duplicate-route cleanup**: detects other `opendesign*` and `open-design*` routes and removes them from the card while protecting routes still used by the default model.

## Quick start

1. Open **Settings → Plugins → OpenDesign Plus** and click **Sign in to OpenDesign**.
2. Verify the device code and approve the request in your browser.
3. Refresh or pick models in the card, then click **Enable selected**.
4. Choose a model under **OpenDesign Plus** in chat. Quota windows and reset cards are available in the sidebar and via `/opendesign-plus-usage`.

## Sidebar usage

- Enabled by **Show plan usage in the sidebar**; turning it off hides both the card preview and sidebar widget and stops background polling.
- The expanded widget shows each quota window, reset countdown, and reset-card controls. The collapsed rail shows the highest used percentage, or `OD` before data is available.
- Quota reads are cached briefly host-side and shared between the card and sidebar. `/opendesign-plus-refresh` syncs the model catalog on demand.
- With multiple accounts the expanded widget lists each account's own windows and reset cards, and its confirmation names the account being spent. The collapsed rail shows the highest used percentage among enabled accounts. Auto routing may also read cached quota on demand even when sidebar polling is off; manual routing does not.

## Configuration

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | Route key in the DSH model picker |
| `baseURL` | `https://amr-link.open-design.ai/v1` | OpenDesign gateway base URL |
| `defaultApi` | `openai-completions` | Default protocol: `openai-completions`, `openai-responses`, or `anthropic-messages` |
| `modelSource` | `catalog` | `catalog` serves available chat models; `selected` serves only enabled models |
| `showUsage` | `true` | Show quota widgets and allow quota/reset-card reads; `false` is a host-side off switch |
| `routingMode` | `auto` | `auto` pools accounts with sticky-session failover; `manual` pins `activeAccountId` |
| `activeAccountId` | `""` | Manual-mode account id; empty means the first enabled account |

## Notes

- Chat route only: image, video, and audio models are excluded from the chat picker.
- Images are forwarded only to models declaring `image` input support, with scaling and request-size limits.
- Requires DSH `>=0.1.0-rc.8 <0.5.0-0` and Node.js `>=22.19.0`.
