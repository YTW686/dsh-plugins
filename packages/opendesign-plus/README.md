# dsh-opendesign-plus

English | [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.zh.md) · [![npm](https://img.shields.io/npm/v/dsh-opendesign-plus)](https://www.npmjs.com/package/dsh-opendesign-plus)

A standalone **OpenDesign** (Go subscription) LLM provider plugin for **DeepSeek Harness (DSH)** with one-click browser device sign-in for the international and China sites, per-region multi-account pools, a live gateway model catalog, per-model wire protocols, and sidebar quota & reset-card tracking.

> Unofficial community plugin. Not affiliated with or endorsed by OpenDesign.

<a href="https://404.do/opendesign">
  <img src="https://raw.githubusercontent.com/yumusb/dsh-plugins/main/packages/opendesign-plus/assets/banner-en.svg" alt="OpenDesign: up to $220 in credits for $10/month, plus 1 bonus reset card via my referral link" width="100%" />
</a>

## Features

- **Standalone `opendesign-plus` route**: Registers **OpenDesign Plus** in the model picker without modifying `llm-pi-ai`.
- **Browser device sign-in & sign-out**: Authenticates via OpenDesign device authorization, stores both control and runtime keys in DSH credentials, and supports one-click **Sign out** revocation cleanup.
- **International & China regions**: Choose **International** (`open-design.ai`) or **China** (`go.opendesign.cn`) in the card before signing in. Each region keeps its own independent account pool, credential slots, account metadata, gateway URL, model selection, model catalog and quota/reset-card state. Only the selected region is active; switching cancels a pending sign-in and leaves the other region's saved accounts intact.
- **Multi-account pool**: Within the selected region, sign in several OpenDesign accounts behind the same `opendesign-plus` route, each with isolated credentials, model catalog, quota and reset cards. Automatic mode keeps sessions sticky and fails over to the next usable account in that region only before any output has been streamed. Manual mode pins one account with no failover.
- **Live catalog & three wire protocols**: Fetches models, context limits, modalities, and pricing tiers directly; supports Chat Completions (default), Responses, and Anthropic Messages per model.
- **Sidebar quota & reset cards**: Displays rolling credit windows (`5 hours` / `7 days`) in both expanded mode and collapsed rail using the same **used percentage** convention as Command Code and OpenCode GO (with remaining-credit details preserved), lets you spend a reset card inline with confirmation, and stays synced with the settings card switch.
- **Model availability check**: Probes every enabled model and offers one-click removal of models the gateway still lists but the provider no longer serves.
- **Duplicate-route cleanup**: Detects duplicate OpenDesign routes in other configurations (`opendesign*` / `open-design*`) and removes them from the card while protecting routes still used by the default model.
- **Chat commands**: Includes `/opendesign-plus-usage` and `/opendesign-plus-refresh`.

## Installation

Requires DSH `0.1.0-rc.8` – `0.4.x` (verified on `0.4.0-rc.1`) and Node.js ≥ 22.19.0.

```bash
# DSH CLI (Desktop or Web)
dsh plugin --profile desktop add dsh-opendesign-plus
dsh plugin --profile web add dsh-opendesign-plus

# Or npm CLI (custom DSH setups)
npm install dsh-opendesign-plus
```

Restart DSH after installation so the plugin bundle and sidebar widget load.

## Quick Start

1. Open **Settings → Plugins → OpenDesign Plus**, choose the **International** or **China** region, then click **Sign in to OpenDesign**. Copy/verify the device code and approve it in your browser.
2. To use more accounts in that region, click **Add account** in the **OpenDesign account pool** and complete device authorization again. Switching region shows that region's own pool.
3. Once signed in, the card loads available chat models automatically (press **Refresh list** anytime for a non-destructive refresh).
4. Filter or pick the models you want and click **Enable selected**.
5. Pick models under **OpenDesign Plus** in chat; monitor your quota windows and reset cards in the bottom-left sidebar or via `/opendesign-plus-usage`.

## Multi-account pool

- **Per-region pools**: the global and China regions each have an independent ordered account pool, routing mode, active account, catalog, quota cache and reset-card pending records. Switching regions never mixes pools and never fails over across regions.
- **Seamless upgrade**: an existing single account in each region becomes that region's `legacy` member and keeps its original credential references, so no new sign-in is required. Global keeps `OPENDESIGN_RUNTIME_KEY` / `OPENDESIGN_CONTROL_KEY`; China keeps `OPENDESIGN_CN_RUNTIME_KEY` / `OPENDESIGN_CN_CONTROL_KEY`. Additional accounts get their own `OPENDESIGN_PLUS_*` (global) or `OPENDESIGN_PLUS_CN_*` (China) references.
- **Add accounts**: under **Settings → Plugins → OpenDesign Plus → OpenDesign account pool**, click **Add account** and complete device authorization again (in the selected region). Signing in with the same uid/e-mail updates credentials in place instead of creating a duplicate.
- **Per-account controls**: enable/disable, move up/down, sign in again, or remove each account in the current region. List order is routing priority. Removal clears only that account's credentials and is refused while it has an unconfirmed reset-card operation.
- **Automatic pool (`routingMode` / `cnRoutingMode`: `"auto"`, default)**: sessions stick to one account via `sessionId`; priority order is followed while accounts whose reported quota window is exhausted, that are cooling down after a failure, or whose plan lacks the requested model are skipped. Failover happens only before the first text, reasoning, or tool-call chunk reaches DSH; once output starts, the error is surfaced rather than splicing two completions. Per-account catalogs are unioned for the picker.
- **Manual account (`routingMode` / `cnRoutingMode`: `"manual"`)**: new requests use only `activeAccountId` / `cnActiveAccountId` in the current region, with no automatic failover.
- **Isolated usage and reset cards**: the card, sidebar, and `/opendesign-plus-usage` show each account in the current region separately. Spending a reset card requires an explicit `accountId` and a confirmation naming that account. Reset cards are never spent automatically, and pending-spend records are stored per region and account.
- **Secrets stay in DSH credentials**: settings store only each account's runtime/control reference names; routes report configured flags, never key values.

## Configuration

Adjustable from **Settings → Plugins → OpenDesign Plus** or `~/.dsh/settings.yaml` (`dsh-opendesign-plus`):

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | Route key in the DSH model picker |
| `region` | `global` | Active region: `global` (international) or `cn` (China); each region has isolated credentials, accounts, models and metadata |
| `baseURL` | `https://amr-link.open-design.ai/v1` | Active gateway base URL; China defaults to `https://api.opendesign.cn/v1` |
| `globalBaseURL` / `cnBaseURL` | region defaults | Saved gateway URL per region, restored when switching back |
| `defaultApi` | `openai-completions` | Default wire protocol (`openai-completions`, `openai-responses`, `anthropic-messages`) |
| `modelSource` / `cnModelSource` | `catalog` | `catalog` serves available chat models; `selected` serves only enabled models (stored separately per region) |
| `showUsage` | `true` | Toggle the sidebar quota widget and card usage panel (disabling pauses background polling) |
| `accounts` / `accountsInitialized` | `[]` / `false` | Global-region account pool and whether an empty list is authoritative |
| `routingMode` | `auto` | Global pool routing: `auto` sticky failover, or `manual` pins `activeAccountId` |
| `activeAccountId` | `""` | Global account used by manual mode; empty means the first enabled account |
| `cnAccounts` / `cnAccountsInitialized` | `[]` / `false` | China-region account pool and whether an empty list is authoritative |
| `cnRoutingMode` | `auto` | China pool routing: `auto` sticky failover, or `manual` pins `cnActiveAccountId` |
| `cnActiveAccountId` | `""` | China account used by manual mode; empty means the first enabled account |

> Automatic routing may read per-account quota on demand (cached for 60 seconds). `showUsage: false` still disables sidebar/card background polling, but does not block those on-demand routing hints. Manual mode never reads quota for selection.

## DSH compatibility

Supports DSH `>=0.1.0-rc.8 <0.5.0-0` on Node.js ≥ 22.19.0 (verified through `0.4.0-rc.1`, with both legacy Settings and Loader Config / React 19), powered by [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit).

## Notes

- Chat route only: image, video, and audio models in the catalog are excluded from the chat picker.
- Images are forwarded only to models declaring `image` input support, scaled to 2048px long edge / 2 MiB per image and capped at 20 MiB encoded per request.
- Multi-account failover happens only before any output is streamed; after output starts, an error is surfaced and never spliced with another account's answer. Reset-card spending is irreversible and always requires an explicit account and confirmation.
- Use multi-account pools only for accounts you are entitled to use, and follow OpenDesign's terms of service.

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/LICENSE)
