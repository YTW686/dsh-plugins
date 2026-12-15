---
"dsh-commandcode-plus": patch
"dsh-opencode-go-plus": patch
"dsh-opendesign-plus": patch
---

Fix styles disappearing after in-place plugin updates or hot reloads: inject each client stylesheet inside the Cordis `apply` lifecycle with its own cleanup, instead of a one-time side effect that could skip injection while an older style tag was still present.
