---
"@yumusb/dsh-plugin-kit": minor
"dsh-commandcode-plus": minor
"dsh-opencode-go-plus": minor
"dsh-opendesign-plus": minor
---

Align the shared plugin capabilities where each provider supports them: add OpenDesign per-model availability checking and duplicate-route cleanup, add inline usage previews with refresh to the Command Code and OpenCode GO cards, and make OpenDesign's `showUsage: false` a true host-side off switch so neither quota nor reset-card reads run in the background. Usage panels poll while visible, share refreshes with their sidebar widgets, and host quota reads coalesce in-flight requests; availability checks distinguish retired, restricted, and unverified models. The plugin kit gains alias-prefix conflict matching.
