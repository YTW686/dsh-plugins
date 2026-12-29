# @yumusb/dsh-plugin-kit

## 0.4.0

### Minor Changes

- d580529: Add international and China region support to OpenDesign: choose the region in the card, keep isolated credential slots, account metadata, gateway URLs, model selections and quota/reset-card state per region, use domestic auth/control/gateway/catalog endpoints for `go.opendesign.cn`, and extend the shared config schema with multiple validated model arrays.

## 0.3.3

### Patch Changes

- 21b15ff: Widen the shared DSH compatibility range to `>=0.1.0-rc.8 <0.5.0-0` across all three plugins, their host peer dependencies, and plugin-kit. Verified against DSH `0.4.0-rc.1` runtime exports and upgrade guides; no breaking surface used by these plugins changed in 0.4.

## 0.3.2

### Patch Changes

- d6026a4: Fix vertically off-center text inside plugin `<select>` controls by using a shared themed select wrapper: native appearance removed, explicit 30px line box within the 32px field, right-side chevron drawn in theme tokens, and the same treatment applied to OpenDesign's protocol picker and OpenCode GO's workspace picker.

## 0.3.1

### Patch Changes

- b67f403: Refine the shared form layout: add top-aligned, wide and compact field-group variants; give the OpenDesign gateway URL the available row width, constrain the default-protocol select to a compact column, and place its protocol helper text directly beneath the select it explains.

## 0.3.0

### Minor Changes

- 5abf75e: Align the shared plugin capabilities where each provider supports them: add OpenDesign per-model availability checking and duplicate-route cleanup, add inline usage previews with refresh to the Command Code and OpenCode GO cards, and make OpenDesign's `showUsage: false` a true host-side off switch so neither quota nor reset-card reads run in the background. Usage panels poll while visible, share refreshes with their sidebar widgets, and host quota reads coalesce in-flight requests; availability checks distinguish retired, restricted, and unverified models. The plugin kit gains alias-prefix conflict matching.
- 5abf75e: Unify all three plugin settings cards on one shared, theme-token-based stylesheet and a single Account → Connection → Usage → Models layout with consistent section headings, fields, buttons, status lines, model rows, and sidebar-usage controls. Export the canonical card theme from `@yumusb/dsh-plugin-kit/client-theme` and add `pnpm sync:ui` plus parity tests so the embedded client CSS cannot drift.
- 5abf75e: Unify the sidebar usage widgets on the shared client theme: common footer shell, header/refresh control, quota row typography, 5px progress track, countdown placement, note/error hierarchy, and 36px rail badge with warn/critical thresholds. Command Code plan footer and OpenDesign reset-card controls follow the same visual system while keeping provider-specific data.

## 0.2.0

### Minor Changes

- 8eb269d: Extract shared config-schema, catalog, modelsdev, adapter, and host helpers into `@yumusb/dsh-plugin-kit`; add Command Code Studio browser sign-in and `/commandcode-plus-usage`; add OpenDesign logout and `/opendesign-plus-{refresh,usage}` commands; harden mutation routes, remove dead code, polish card/sidebar UX, and refresh READMEs and package metadata across all plugins.

## 0.1.1

### Patch Changes

- 7dbcbaa: Adopt shared `@yumusb/dsh-plugin-kit` compatibility, wire, adapter, and host helpers across all `dsh-*-plus` plugins; align `dsh-opencode-go-plus` peerDependencies (`<0.4.0-0`), `tool`-role handling, and `imageRequestTarget` override.
