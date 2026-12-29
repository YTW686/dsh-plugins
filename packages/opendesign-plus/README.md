# dsh-opendesign-plus

English | [中文](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/README.zh.md) · [![npm](https://img.shields.io/npm/v/dsh-opendesign-plus)](https://www.npmjs.com/package/dsh-opendesign-plus)

A standalone **OpenDesign** (Go subscription) LLM provider plugin for **DeepSeek Harness (DSH)** with one-click browser device sign-in for the international and China sites, a live gateway model catalog, per-model wire protocols, and sidebar quota & reset-card tracking.

> Unofficial community plugin. Not affiliated with or endorsed by OpenDesign.

<a href="https://404.do/opendesign">
  <img src="https://raw.githubusercontent.com/yumusb/dsh-plugins/main/packages/opendesign-plus/assets/banner-en.svg" alt="OpenDesign: up to $220 in credits for $10/month, plus 1 bonus reset card via my referral link" width="100%" />
</a>

## Features

- **Standalone `opendesign-plus` route**: Registers **OpenDesign Plus** in the model picker without modifying `llm-pi-ai`.
- **Browser device sign-in & sign-out**: Authenticates via OpenDesign device authorization, stores both control and runtime keys in DSH credentials, and supports one-click **Sign out** revocation cleanup.
- **International & China regions**: Choose **International** (`open-design.ai`) or **China** (`go.opendesign.cn`) in the card before signing in. Each region keeps its own credential slots, account metadata, gateway URL, model selection, model catalog and quota/reset-card state. Only the selected region is active; switching cancels a pending sign-in and leaves the other region's saved sign-in intact.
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
2. Once signed in, the card loads available chat models automatically (press **Refresh list** anytime for a non-destructive refresh).
3. Filter or pick the models you want and click **Enable selected**.
4. Pick models under **OpenDesign Plus** in chat; monitor your quota windows and reset cards in the bottom-left sidebar or via `/opendesign-plus-usage`.

## Configuration

Adjustable from **Settings → Plugins → OpenDesign Plus** or `~/.dsh/settings.yaml` (`dsh-opendesign-plus`):

| Field | Default | Purpose |
| --- | --- | --- |
| `providerRoute` | `opendesign-plus` | Route key in the DSH model picker |
| `region` | `global` | Active region: `global` (international) or `cn` (China); each region has isolated credentials, models and metadata |
| `baseURL` | `https://amr-link.open-design.ai/v1` | Active gateway base URL; China defaults to `https://api.opendesign.cn/v1` |
| `globalBaseURL` / `cnBaseURL` | region defaults | Saved gateway URL per region, restored when switching back |
| `defaultApi` | `openai-completions` | Default wire protocol (`openai-completions`, `openai-responses`, `anthropic-messages`) |
| `modelSource` / `cnModelSource` | `catalog` | `catalog` serves available chat models; `selected` serves only enabled models (stored separately per region) |
| `showUsage` | `true` | Toggle the sidebar quota widget and card usage panel (disabling pauses background polling) |

## DSH compatibility

Supports DSH `>=0.1.0-rc.8 <0.5.0-0` on Node.js ≥ 22.19.0 (verified through `0.4.0-rc.1`, with both legacy Settings and Loader Config / React 19), powered by [`@yumusb/dsh-plugin-kit`](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit).

## Notes

- Chat route only: image, video, and audio models in the catalog are excluded from the chat picker.
- Images are forwarded only to models declaring `image` input support, scaled to 2048px long edge / 2 MiB per image and capped at 20 MiB encoded per request.

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/opendesign-plus/LICENSE)
