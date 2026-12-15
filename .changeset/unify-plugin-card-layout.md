---
"@yumusb/dsh-plugin-kit": minor
"dsh-commandcode-plus": patch
"dsh-opencode-go-plus": patch
"dsh-opendesign-plus": patch
---

Unify all three plugin settings cards on one shared, theme-token-based stylesheet and a single Account → Connection → Usage → Models layout with consistent section headings, fields, buttons, status lines, model rows, and sidebar-usage controls. Export the canonical card theme from `@yumusb/dsh-plugin-kit/client-theme` and add `pnpm sync:ui` plus parity tests so the embedded client CSS cannot drift.
