---
"dsh-opendesign-plus": minor
---

Add a per-region multi-account pool to the existing `opendesign-plus` route. Each region (international and China) keeps an independent account pool with per-account credential references, model catalogs, quota caches and reset-card pending records; the existing single account of each region migrates to `legacy` with its original credential references and needs no re-login. Automatic routing keeps sessions sticky and fails over only before the first output chunk within the current region; manual routing pins one account. Reset cards require an explicit account and confirmation and are never spent automatically.
