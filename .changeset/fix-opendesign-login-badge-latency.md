---
"dsh-opendesign-plus": patch
---

Apply OpenDesign bootstrap responses independently under the existing load-ownership guard: the account badge and usage sign-in hint now switch to signed-in as soon as the fast config/status reads land, instead of waiting for a slow `/models-info` refresh to finish.
