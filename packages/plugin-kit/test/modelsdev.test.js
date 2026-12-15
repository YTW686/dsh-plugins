import assert from "node:assert/strict";
import test from "node:test";

import { extractCanonicalIndex, extractCatalog, normalizeModel, protocolForNpm } from "../lib/modelsdev.js";

test("modelsdev extracts provider catalog and cross-provider canonical capabilities", () => {
	assert.equal(protocolForNpm("@ai-sdk/anthropic"), "anthropic-messages");
	assert.equal(protocolForNpm("@ai-sdk/openai"), "openai-responses");

	const payload = {
		anthropic: {
			npm: "@ai-sdk/anthropic",
			models: {
				"claude-sonnet": {
					canonical_model_id: "claude-sonnet-canonical",
					name: "Claude Sonnet",
					modalities: { input: ["text", "image", "pdf"] },
					reasoning: true,
					reasoning_options: [{ type: "effort", values: ["none", "low", "high"] }],
					limit: { context: 200000, output: 16384 }
				}
			}
		},
		"opencode-go": {
			npm: "@ai-sdk/openai-compatible",
			models: {
				"glm-5": {
					name: "GLM 5",
					limit: { context: 128000, output: 8192 }
				}
			}
		}
	};

	const catalog = extractCatalog(payload, "opencode-go");
	assert.equal(catalog.get("glm-5").api, "openai-completions");
	const canonical = extractCanonicalIndex(payload);
	assert.deepEqual(canonical.get("claude-sonnet-canonical").input, ["text", "image"]);
	assert.deepEqual(canonical.get("claude-sonnet-canonical").efforts, ["low", "high"]);
	assert.equal(normalizeModel({ name: "Plain" }, "openai-completions").offWire, undefined);
});
