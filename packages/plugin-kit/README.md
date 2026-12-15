# @yumusb/dsh-plugin-kit

Shared compatibility boundary, `@earendil-works/pi-ai` wire adapter helpers, host/web helpers, and manifest assertions for `dsh-*-plus` plugins.

## Subpath Exports

- `@yumusb/dsh-plugin-kit` — re-exports `./compat`, `./adapter-helpers`, `./pi-wire`, and `./host-helpers`.
- `@yumusb/dsh-plugin-kit/compat` — namespace-imported DSH host bindings and cross-generation fallbacks (`assertUsableApiKey`, `ToolCallId`, `resolveImageAttachmentAccess`, `INVALID_CREDENTIAL_CODE`, `llmErrorCode`).
- `@yumusb/dsh-plugin-kit/adapter-helpers` — `imageRequestTarget`, `prepareImages`, `messageHasImages`, `requestOutputCap`, `effortLabel`.
- `@yumusb/dsh-plugin-kit/pi-wire` — `SUPPORTED_PROTOCOLS`, `endpointFor`, `toPiModel`, `toPiContext`, `mapUsage`, `classifyPiAiError`, `mapStopReason`, `streamVia`.
- `@yumusb/dsh-plugin-kit/host-helpers` — `settingsValue`, `resolveCredential`, `requireCredential`, `readJsonBody`, `wireBase`, `assertMutationRequest`, `shortHash`, `injectGraphRow`, `mountClientBundle`.
- `@yumusb/dsh-plugin-kit/testing` — `DSH_SUPPORTED_RANGE`, `DSH_HOST_PEERS`, `assertDshPluginManifest`.
