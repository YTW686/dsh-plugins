> Unofficial community plugin. Not affiliated with or endorsed by OpenDesign.

## Features

- **Standalone `opendesign-plus` route**: appears as **OpenDesign Plus** in the model picker without changing `llm-pi-ai`.
- **Browser device sign-in**: authorize in the browser once; the plugin stores the control and runtime keys in DSH credentials. Sign out clears both credentials and cached account data.
- **International and China regions**: choose the international site or **China** (`go.opendesign.cn`) before signing in. Credentials, account pools, account metadata, gateway, models, catalog and quota/reset cards are isolated per region; only one region is active at a time, and switching preserves the other region's saved accounts.
- **Per-region multi-account pool**: the selected region can serve several signed-in accounts. Each account has its own credential refs, gateway catalog, quota cache, and reset-card pending record. The legacy single account of each region is migrated as `legacy` without re-login, keeping its original credential refs. Auto mode follows list priority with sticky sessions, skips exhausted/cooling-down accounts and models absent from that plan's catalog, and fails over only before the first output chunk. Manual mode pins one account in the current region with no failover. Reset cards always require an explicit account and confirmation, and pending records are isolated per region and account.
- **Live catalog and three wire protocols**: reads models, context/output limits, modalities, and pricing tiers from the gateway. Each model is called over Chat Completions, Responses, or Anthropic Messages as appropriate.
- **Sidebar quota and reset cards**: shows rolling 5-hour and 7-day windows as **used percentages** (with remaining credits as detail), plus reset-card count, nearest expiry, and inline confirmed use. The collapsed rail and settings card stay in sync.
- **Model availability check**: probes enabled models with zero-token validation requests and offers one-click removal for models the provider no longer serves.
- **Dated snapshot clarity & media filtering**: classifies non-text models directly from gateway `output_modalities`, inherits credit multipliers and plan tiers for dated snapshot IDs from their base model in `plans.json`, deduplicates colliding floating display names (so e.g. `deepseek-v4.1-flash` and `-1214` / `-1017` / `-1217` stay distinct everywhere), shows full IDs across multi-version families, and labels dated versions neutrally as **Date snapshot**.
- **Duplicate-route cleanup**: detects other `opendesign*` and `open-design*` routes and removes them from the card while protecting routes still used by the default model.

## Quick start

1. Open **Settings → Plugins → OpenDesign Plus**, choose **International** or **China**, then click **Sign in to OpenDesign**.
2. Verify the device code and approve the request in your browser. Use **Add account** in the selected region's account pool for more accounts.
3. Refresh or pick models in the card, then click **Enable selected**.
4. Choose a model under **OpenDesign Plus** in chat. Quota windows and reset cards are available in the sidebar and via `/opendesign-plus-usage`.

## Sidebar usage

- Enabled by **Show plan usage in the sidebar**; turning it off hides both the card preview and sidebar widget and stops background polling.
- The expanded widget shows each quota window, reset countdown, and reset-card controls. The collapsed rail shows the highest used percentage, or `OD` before data is available.
- Quota reads are cached briefly host-side and shared between the card and sidebar. `/opendesign-plus-refresh` syncs the model catalog on demand.
- With multiple accounts the expanded widget lists each current-region account's own windows and reset cards, and its confirmation names the account being spent. The collapsed rail shows the highest used percentage among enabled accounts in the current region. Auto routing may also read cached quota on demand even when sidebar polling is off; manual routing does not.

## Configuration

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | Route key in the DSH model picker |
| `region` | `global` | Active region: `global` or `cn` (China); credentials, account pools, models and metadata are stored separately per region |
| `baseURL` | `https://amr-link.open-design.ai/v1` | Active gateway URL; China defaults to `https://api.opendesign.cn/v1` |
| `globalBaseURL` / `cnBaseURL` | region defaults | Saved gateway URL per region, restored on switching |
| `defaultApi` | `openai-completions` | Default protocol: `openai-completions`, `openai-responses`, or `anthropic-messages` |
| `modelSource` / `cnModelSource` | `catalog` | `catalog` serves available chat models; `selected` serves only enabled models, per region |
| `showUsage` | `true` | Show quota widgets and allow quota/reset-card reads; `false` is a host-side off switch |
| `accounts` / `accountsInitialized` | `[]` / `false` | Global-region account pool and authoritative-empty flag |
| `routingMode` | `auto` | Global pool routing; `manual` pins `activeAccountId` |
| `activeAccountId` | `""` | Manual-mode global account id; empty means the first enabled account |
| `cnAccounts` / `cnAccountsInitialized` | `[]` / `false` | China-region account pool and authoritative-empty flag |
| `cnRoutingMode` | `auto` | China pool routing; `manual` pins `cnActiveAccountId` |
| `cnActiveAccountId` | `""` | Manual-mode China account id; empty means the first enabled account |

## Notes

- Chat route only: image, video, and audio models are excluded from the chat picker.
- Images are forwarded only to models declaring `image` input support, with scaling and request-size limits.
- Multi-account failover only happens before any output chunk is streamed; a failure after output starts is surfaced and never merged with another account. Reset-card spending is irreversible and requires an explicit account and confirmation.
- Requires DSH `>=0.1.0-rc.8 <0.5.0-0` (verified through `0.4.0-rc.1`) and Node.js `>=22.19.0`.
