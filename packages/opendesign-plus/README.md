# dsh-opendesign-plus

English | [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.zh.md) · [![npm](https://img.shields.io/npm/v/dsh-opendesign-plus)](https://www.npmjs.com/package/dsh-opendesign-plus)

A standalone **OpenDesign** (Go subscription) LLM provider plugin for **DeepSeek Harness (DSH)** with one-click browser device sign-in, a live gateway model catalog, per-model wire protocols, and sidebar quota & reset-card tracking.

> Unofficial community plugin. Not affiliated with or endorsed by OpenDesign.

<a href="https://404.do/opendesign">
  <img src="https://raw.githubusercontent.com/yumusb/dsh-plugins/main/packages/opendesign-plus/assets/banner-en.svg" alt="OpenDesign: up to $220 in credits for $10/month, plus 1 bonus reset card via my referral link" width="100%" />
</a>

## Features

- **Standalone `opendesign-plus` route**: Registers **OpenDesign Plus** in the model picker without modifying `llm-pi-ai`.
- **Browser device sign-in & sign-out**: Authenticates via OpenDesign device authorization, stores both control and runtime keys in DSH credentials, and supports one-click **Sign out** revocation cleanup.
- **Multi-account pool (added in this fork)**: Sign in several OpenDesign accounts behind the same `opendesign-plus` route with per-account credentials, model catalogs, quotas, and reset cards. Automatic mode keeps sessions sticky and fails over to the next usable account only before any output has been streamed.
- **Live catalog & three wire protocols**: Fetches models, context limits, modalities, and pricing tiers directly; supports Chat Completions (default), Responses, and Anthropic Messages per model.
- **Sidebar quota & reset cards**: Displays rolling credit windows (`5 hours` / `7 days`) in both expanded mode and collapsed rail using the same **used percentage** convention as Command Code and OpenCode GO (with remaining-credit details preserved), lets you spend a reset card inline with confirmation, and stays synced with the settings card switch.
- **Model availability check**: Probes every enabled model and offers one-click removal of models the gateway still lists but the provider no longer serves.
- **Duplicate-route cleanup**: Detects duplicate OpenDesign routes in other configurations (`opendesign*` / `open-design*`) and removes them from the card while protecting routes still used by the default model.
- **Chat commands**: Includes `/opendesign-plus-usage` and `/opendesign-plus-refresh`.

## Installation

Requires DSH `>=0.1.0-rc.8 <0.5.0-0` and Node.js ≥ 22.19.0.

```bash
# DSH CLI (Desktop or Web)
dsh plugin --profile desktop add dsh-opendesign-plus
dsh plugin --profile web add dsh-opendesign-plus

# Or npm CLI (custom DSH setups)
npm install dsh-opendesign-plus
```

Restart DSH after installation so the plugin bundle and sidebar widget load.

## Quick Start

1. Open **Settings → Plugins → OpenDesign Plus**, click **Sign in to OpenDesign**, copy/verify the device code, and approve it in your browser.
2. Once signed in, the card loads available chat models automatically (press **Refresh list** anytime for a non-destructive refresh).
3. Filter or pick the models you want and click **Enable selected**.
4. Pick models under **OpenDesign Plus** in chat; monitor your quota windows and reset cards in the bottom-left sidebar or via `/opendesign-plus-usage`.

## Multi-account pool

- **Seamless upgrade**: the existing single account becomes the first `legacy` member and keeps its original credential reference names, so no new sign-in is required.
- **Add accounts**: under **Settings → Plugins → OpenDesign Plus → OpenDesign account pool**, click **Add account** and complete device authorization again. Signing in with the same uid/e-mail updates credentials in place instead of creating a duplicate.
- **Per-account controls**: enable/disable, move up/down, sign in again, or remove each account. List order is routing priority. Removal clears only that account's credentials and is refused while it has an unconfirmed reset-card operation.
- **Automatic pool (`routingMode: "auto"`, default)**: sessions stick to one account via `sessionId`; priority order is followed while accounts whose reported quota window is exhausted or that are cooling down after a failure are skipped. Failover happens only before the first text, reasoning, or tool-call chunk reaches DSH; once output starts, the error is surfaced rather than splicing two completions. Per-account catalogs are unioned for the picker, and auto routing only considers accounts whose catalog lists the requested model.
- **Manual account (`routingMode: "manual"`)**: new requests use only `activeAccountId`, with no automatic failover.
- **Isolated usage and reset cards**: the card, sidebar, and `/opendesign-plus-usage` show each account separately. Spending a reset card requires an explicit `accountId` and a confirmation naming that account. Reset cards are never spent automatically, and pending-spend records are stored per account.
- **Secrets stay in DSH credentials**: settings store only each account's runtime/control reference names; routes report configured flags, never key values.

## Configuration

Adjustable from **Settings → Plugins → OpenDesign Plus** or `~/.dsh/settings.yaml` (`dsh-opendesign-plus`):

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | Route key in the DSH model picker |
| `baseURL` | `https://amr-link.open-design.ai/v1` | OpenDesign gateway base URL |
| `defaultApi` | `openai-completions` | Default wire protocol (`openai-completions`, `openai-responses`, `anthropic-messages`) |
| `modelSource` | `catalog` | `catalog` serves all available chat models; `selected` serves only enabled `models` |
| `showUsage` | `true` | Toggle the sidebar quota widget and card usage panel (disabling pauses background polling) |
| `routingMode` | `auto` | `auto` pools accounts with sticky-session failover; `manual` pins the selected account |
| `activeAccountId` | `""` | Account id used by manual mode; empty means the first enabled account |

> Automatic routing may read per-account quota on demand (cached for 60 seconds). `showUsage: false` still disables sidebar/card background polling, but does not block those on-demand routing hints. Manual mode never reads quota for selection.

## DSH compatibility

Supports DSH `>=0.1.0-rc.8 <0.5.0-0` on Node.js ≥ 22.19.0 (both legacy Settings and Loader Config / React 19), powered by [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit).

## Notes

- Chat route only: image, video, and audio models in the catalog are excluded from the chat picker.
- Images are forwarded only to models declaring `image` input support, scaled to 2048px long edge / 2 MiB per image and capped at 20 MiB encoded per request.

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/LICENSE)
