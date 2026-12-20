---
"dsh-opendesign-plus": patch
---

Clarify upstream dated model aliases in the OpenDesign model picker: rows that belong to the same model family (for example `deepseek-v4.1-flash` and its `-1214` snapshot alias) now always show their full gateway IDs, dated aliases get a visible tag, and selected legacy aliases produce a warning with a one-click migration to the canonical ID before applying.
