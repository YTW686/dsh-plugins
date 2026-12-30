# dsh-opendesign-plus

## 0.6.0

### Minor Changes

- Merge upstream `dsh-opendesign-plus 0.5.0`: international and China region support (region selector, isolated regional credential slots, account metadata, gateway URLs, model selections/catalogs and quota/reset-card state; domestic auth/control/gateway/catalog endpoints for `go.opendesign.cn`; shared config schema extended with multiple validated model arrays), upstream DSH `0.4.0-rc.1` compatibility, and `@yumusb/dsh-plugin-kit 0.4.0`.
- Make the multi-account pool per region: global and China each have independent account lists (`accounts` / `cnAccounts`), routing mode, active account, model catalog union, quota caches, login targets, pool health/session bindings and reset-card pending records. Switching regions never mixes pools and never fails over across regions.
- Migration: an existing single account per region becomes that region's implicit `legacy` member with its original metadata and credential references, so no re-login is required. Global keeps `OPENDESIGN_RUNTIME_KEY` / `OPENDESIGN_CONTROL_KEY`; China keeps `OPENDESIGN_CN_RUNTIME_KEY` / `OPENDESIGN_CN_CONTROL_KEY`. Existing fork 0.5.1 global `accounts` arrays keep their stored references. Additional accounts use `OPENDESIGN_PLUS_<ID>_*` (global) or `OPENDESIGN_PLUS_CN_<ID>_*` (China), with credential references validated as unique across both pools.
- Automatic routing keeps sessions sticky within the current region and fails over only before the first output chunk; manual mode pins one account in the current region. Usage, reset-card lists and spending operate on the current region and account; pending reset records are isolated per region and account while legacy/upstream pending files remain settleable. Reset cards are never spent automatically and always require an explicit account and confirmation.
- The card adds a region selector and shows only the selected region's account pool; the sidebar labels the region and lists that region's accounts. API responses report the active `region`.
- Update the English and Chinese README and DETAIL documents, add regression tests for region-aware account pools, migration and segment isolation, and keep the DSH range regression test covering `0.4.0-alpha.1` and `0.4.0-rc.1`.

## 0.5.1

### Patch Changes

- Restore loading on DSH 0.4.0-alpha.1: widen `engines.dsh` and the DSH peer ranges from `>=0.1.0-rc.8 <0.4.0-0` to `>=0.1.0-rc.8 <0.5.0-0` so the bundle is no longer refused with `incompatible-version`. On DSH 0.4 the existing `dsh.client` manifest and `./client` export are composed into the boot graph automatically; no client code changes are needed. Add a range regression test for 0.4.0-alpha.1.

## 0.5.0

### Minor Changes

- Add a multi-account pool behind the existing `opendesign-plus` route: per-account credential references, legacy account migration, device sign-in for additional accounts, enable/disable/reorder/remove controls, per-account usage and reset cards with isolated pending records, automatic sticky-session routing with pre-output failover, and a strict manual routing mode. Reset cards are never spent automatically.

## 0.4.11

### Patch Changes

- 3713364: Classify non-text OpenDesign media models directly from gateway `architecture.output_modalities`, inherit pricing multipliers and plan tiers for dated snapshot IDs from their base model in `plans.json`, strip colliding trailing dates from floating model names when the matching dated snapshot is live, and replace the misleading legacy-alias warning with neutral `Date snapshot` / `日期快照` labeling and full IDs across multi-version families.

## 0.4.10

### Patch Changes

- 7c10af8: Auto-dismiss the sidebar reset-card success banner after 6 seconds (and clear it on refresh, cancel, or usage toggle) and invalidate the cached usage quota immediately when a reset card spend lands.

## 0.4.9

### Patch Changes

- a5562b6: Add dedicated localized plugin detail documents for all three plugins: Chinese UI now renders the Chinese `docs/DETAIL.zh.md` document and English UI renders `docs/DETAIL.md` via `meta.detail`, instead of falling back to the English package README. The documents cover localized features, quick start, sidebar usage, configuration, and limitations, and are included in the published package.

## 0.4.8

### Patch Changes

- 1c8c305: Add an OpenDesign login recovery path: when the card is idle it reconciles with the host on mount and on window focus/visibilitychange, so an approval missed by the pending poll or a renderer state reset still switches the badge, sign-in buttons, and refreshed config to signed-in without reopening the plugin page.

## 0.4.7

### Patch Changes

- 7f376bc: Apply OpenDesign bootstrap responses independently under the existing load-ownership guard: the account badge and usage sign-in hint now switch to signed-in as soon as the fast config/status reads land, instead of waiting for a slow `/models-info` refresh to finish.

## 0.4.6

### Patch Changes

- 255b8c0: Fix account sign-in cards staying logged out after browser approval until the page is reopened. Bootstrap/login requests now carry sequence guards so slow initial responses cannot overwrite newer pending or approved state; approval polling uses a single-flight rescheduling loop with visibility/focus wake-ups for background-throttled windows, and refreshes account config, models, and usage immediately.

## 0.4.5

### Patch Changes

- d6026a4: Fix vertically off-center text inside plugin `<select>` controls by using a shared themed select wrapper: native appearance removed, explicit 30px line box within the 32px field, right-side chevron drawn in theme tokens, and the same treatment applied to OpenDesign's protocol picker and OpenCode GO's workspace picker.
- Updated dependencies [d6026a4]
  - @yumusb/dsh-plugin-kit@0.3.2

## 0.4.4

### Patch Changes

- b67f403: Refine the shared form layout: add top-aligned, wide and compact field-group variants; give the OpenDesign gateway URL the available row width, constrain the default-protocol select to a compact column, and place its protocol helper text directly beneath the select it explains.
- Updated dependencies [b67f403]
  - @yumusb/dsh-plugin-kit@0.3.1

## 0.4.3

### Patch Changes

- db20492: Unify model row presentation and model-section wording: shared compact K/M context and output formatting, reasoning capability tags across all three cards, short Chat/Responses/Messages protocol labels (Alpha CLI for Command Code's alpha channel), redundant gateway IDs hidden in OpenDesign like the other cards, and consistent Chinese/English refresh, search, and selection-count wording.

## 0.4.2

### Patch Changes

- 51dab91: Unify usage display wording with the other plus plugins: OpenDesign quota bars, rail badge, card usage panel, and `/opendesign-plus-usage` now report used percentages (with remaining credits kept as detail) and share the 70%/90% warning thresholds.

## 0.4.1

### Patch Changes

- 045f9e2: Fix styles disappearing after in-place plugin updates or hot reloads: inject each client stylesheet inside the Cordis `apply` lifecycle with its own cleanup, instead of a one-time side effect that could skip injection while an older style tag was still present.

## 0.4.0

### Minor Changes

- 5abf75e: Align the shared plugin capabilities where each provider supports them: add OpenDesign per-model availability checking and duplicate-route cleanup, add inline usage previews with refresh to the Command Code and OpenCode GO cards, and make OpenDesign's `showUsage: false` a true host-side off switch so neither quota nor reset-card reads run in the background. Usage panels poll while visible, share refreshes with their sidebar widgets, and host quota reads coalesce in-flight requests; availability checks distinguish retired, restricted, and unverified models. The plugin kit gains alias-prefix conflict matching.

### Patch Changes

- 5abf75e: Unify all three plugin settings cards on one shared, theme-token-based stylesheet and a single Account → Connection → Usage → Models layout with consistent section headings, fields, buttons, status lines, model rows, and sidebar-usage controls. Export the canonical card theme from `@yumusb/dsh-plugin-kit/client-theme` and add `pnpm sync:ui` plus parity tests so the embedded client CSS cannot drift.
- 5abf75e: Unify the sidebar usage widgets on the shared client theme: common footer shell, header/refresh control, quota row typography, 5px progress track, countdown placement, note/error hierarchy, and 36px rail badge with warn/critical thresholds. Command Code plan footer and OpenDesign reset-card controls follow the same visual system while keeping provider-specific data.
- Updated dependencies [5abf75e]
- Updated dependencies [5abf75e]
- Updated dependencies [5abf75e]
  - @yumusb/dsh-plugin-kit@0.3.0

## 0.3.0

### Minor Changes

- 8eb269d: Extract shared config-schema, catalog, modelsdev, adapter, and host helpers into `@yumusb/dsh-plugin-kit`; add Command Code Studio browser sign-in and `/commandcode-plus-usage`; add OpenDesign logout and `/opendesign-plus-{refresh,usage}` commands; harden mutation routes, remove dead code, polish card/sidebar UX, and refresh READMEs and package metadata across all plugins.

### Patch Changes

- Updated dependencies [8eb269d]
  - @yumusb/dsh-plugin-kit@0.2.0

## 0.2.7

### Patch Changes

- 7dbcbaa: Adopt shared `@yumusb/dsh-plugin-kit` compatibility, wire, adapter, and host helpers across all `dsh-*-plus` plugins; align `dsh-opencode-go-plus` peerDependencies (`<0.4.0-0`), `tool`-role handling, and `imageRequestTarget` override.
- Updated dependencies [7dbcbaa]
  - @yumusb/dsh-plugin-kit@0.1.1
