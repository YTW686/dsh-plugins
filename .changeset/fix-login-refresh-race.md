---
"dsh-commandcode-plus": patch
"dsh-opencode-go-plus": patch
"dsh-opendesign-plus": patch
---

Fix account sign-in cards staying logged out after browser approval until the page is reopened. Bootstrap/login requests now carry sequence guards so slow initial responses cannot overwrite newer pending or approved state; approval polling uses a single-flight rescheduling loop with visibility/focus wake-ups for background-throttled windows, and refreshes account config, models, and usage immediately.
