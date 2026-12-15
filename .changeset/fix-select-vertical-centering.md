---
"@yumusb/dsh-plugin-kit": patch
"dsh-commandcode-plus": patch
"dsh-opencode-go-plus": patch
"dsh-opendesign-plus": patch
---

Fix vertically off-center text inside plugin `<select>` controls by using a shared themed select wrapper: native appearance removed, explicit 30px line box within the 32px field, right-side chevron drawn in theme tokens, and the same treatment applied to OpenDesign's protocol picker and OpenCode GO's workspace picker.
