# @yumusb/dsh-plugin-kit

[![npm](https://img.shields.io/npm/v/@yumusb/dsh-plugin-kit)](https://www.npmjs.com/package/@yumusb/dsh-plugin-kit)

Shared compatibility boundary, dependency-free schema/catalog builders, `@earendil-works/pi-ai` wire encoding, host/web helpers, and manifest assertions for `dsh-*-plus` DeepSeek Harness (DSH) plugins.

## Subpath Exports

| Subpath | Contents |
| --- | --- |
| `@yumusb/dsh-plugin-kit` | Convenience re-exports of `./compat`, `./config-schema`, `./catalog`, `./modelsdev`, `./adapter-helpers`, `./pi-wire`, `./host-helpers` |
| `@yumusb/dsh-plugin-kit/compat` | Cross-version DSH host bindings (`LlmAdapter`, `LlmError`, `ReasoningEffortId`, `ToolCallId`, `assertUsableApiKey`, `attributionHeaders`, `credentialRef`, `resolveImageAttachmentAccess`, `INVALID_CREDENTIAL_CODE`, `llmErrorCode`) |
| `@yumusb/dsh-plugin-kit/config-schema` | Dependency-free Standard Schema + DSH `toJSON()` schema builder (`MODEL_SOURCES`, `WIRE_PROTOCOLS`, `validateModelEntry`, `createConfigSchema`) |
| `@yumusb/dsh-plugin-kit/catalog` | Localized capability tags & model catalog resolution (`normalizeLocale`, `CAPABILITY_TAGS`, `capabilityTags`, `displayName`, `declaredInput`, `resolveEntry`, `catalogEntryFields`, `catalogIds`, `servedEntries`) |
| `@yumusb/dsh-plugin-kit/modelsdev` | `models.dev` catalog parser and fetcher (`MODELS_DEV_URL`, `PROTOCOL_BY_NPM`, `protocolForNpm`, `supportedModalities`, `effortLevels`, `normalizeModel`, `extractCatalog`, `extractCanonicalIndex`, `fetchModelsDevBundle`) |
| `@yumusb/dsh-plugin-kit/adapter-helpers` | Shared `LlmAdapter` helpers (`imageRequestTarget`, `prepareImages`, `messageHasImages`, `requestOutputCap`, `effortLabel`, `buildRetryPolicy`, `buildResolvedModelInfo`) |
| `@yumusb/dsh-plugin-kit/pi-wire` | Protocol-independent `@earendil-works/pi-ai` bridge (`SUPPORTED_PROTOCOLS`, `endpointFor`, `toPiModel`, `toPiContext`, `mapUsage`, `classifyPiAiError`, `mapStopReason`, `streamVia`) |
| `@yumusb/dsh-plugin-kit/host-helpers` | Settings generation binding, conflict-tolerant adapter registration, duplicate-route scanner/remover, wire credential probing, CSRF-hardened JSON route helpers, and self-hosted bundle mounting (`createSettingsBinding`, `createAdapterRegistrar`, `findConflictingRoutes`, `createConflictReporter`, `defaultModelProvider`, `removeConflictingRoute`, `probeWireCredential`, `completionPath`, `probeBody`, `availabilityOf`, `responseText`, `settingsValue`, `resolveCredential`, `requireCredential`, `readJsonBody`, `jsonResponse`, `uiLocale`, `mapLimit`, `wireBase`, `assertMutationRequest`, `shortHash`, `injectGraphRow`, `mountClientBundle`) |
| `@yumusb/dsh-plugin-kit/testing` | Plugin manifest & metadata test utilities (`DSH_SUPPORTED_RANGE`, `DSH_HOST_PEERS`, `assertDshPluginManifest`) |
| `@yumusb/dsh-plugin-kit/client-theme` | Shared settings-card and sidebar usage-widget stylesheet source (`CARD_PREFIXES`, `cardCss(prefix)`, `usageWidgetCss(kind)`) embedded into each plugin's browser bundle by `pnpm sync:ui` |

## License

[MIT](https://github.com/yumusb/dsh-plugins/blob/main/packages/plugin-kit/LICENSE)
