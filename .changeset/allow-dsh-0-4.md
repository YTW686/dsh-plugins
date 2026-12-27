---
"@yumusb/dsh-plugin-kit": patch
"dsh-commandcode-plus": patch
"dsh-opencode-go-plus": patch
"dsh-opendesign-plus": patch
---

Widen the shared DSH compatibility range to `>=0.1.0-rc.8 <0.5.0-0` across all three plugins, their host peer dependencies, and plugin-kit. Verified against DSH `0.4.0-rc.1` runtime exports and upgrade guides; no breaking surface used by these plugins changed in 0.4.
