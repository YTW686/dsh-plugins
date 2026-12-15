# dsh-opencode-go-plus

## 1.3.0

### Minor Changes

- c998b1e: Switch OpenCode GO authentication to OpenCode Console browser device login (OAuth with rotating refresh tokens and workspace selection), keep existing API keys as a legacy fallback, and never send account tokens to custom relay URLs.

## 1.2.3

### Patch Changes

- 7dbcbaa: Adopt shared `@yumusb/dsh-plugin-kit` compatibility, wire, adapter, and host helpers across all `dsh-*-plus` plugins; align `dsh-opencode-go-plus` peerDependencies (`<0.4.0-0`), `tool`-role handling, and `imageRequestTarget` override.
- Updated dependencies [7dbcbaa]
  - @yumusb/dsh-plugin-kit@0.1.1
