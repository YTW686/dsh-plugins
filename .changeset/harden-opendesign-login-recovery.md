---
"dsh-opendesign-plus": patch
---

Add an OpenDesign login recovery path: when the card is idle it reconciles with the host on mount and on window focus/visibilitychange, so an approval missed by the pending poll or a renderer state reset still switches the badge, sign-in buttons, and refreshed config to signed-in without reopening the plugin page.
