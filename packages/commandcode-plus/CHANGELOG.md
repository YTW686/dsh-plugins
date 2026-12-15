# dsh-commandcode-plus

## 0.2.0

### Minor Changes

- 8eb269d: Extract shared config-schema, catalog, modelsdev, adapter, and host helpers into `@yumusb/dsh-plugin-kit`; add Command Code Studio browser sign-in and `/commandcode-plus-usage`; add OpenDesign logout and `/opendesign-plus-{refresh,usage}` commands; harden mutation routes, remove dead code, polish card/sidebar UX, and refresh READMEs and package metadata across all plugins.

### Patch Changes

- Updated dependencies [8eb269d]
  - @yumusb/dsh-plugin-kit@0.2.0

## 0.1.4

### Patch Changes

- 7dbcbaa: Adopt shared `@yumusb/dsh-plugin-kit` compatibility, wire, adapter, and host helpers across all `dsh-*-plus` plugins; align `dsh-opencode-go-plus` peerDependencies (`<0.4.0-0`), `tool`-role handling, and `imageRequestTarget` override.
- Updated dependencies [7dbcbaa]
  - @yumusb/dsh-plugin-kit@0.1.1
