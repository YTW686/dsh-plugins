import assert from "node:assert/strict";
import test from "node:test";

import { llmErrorCode } from "../lib/compat.js";
import {
	effortLabel,
	imageRequestTarget,
	messageHasImages,
	prepareImages,
	requestOutputCap
} from "../lib/adapter-helpers.js";

test("imageRequestTarget emits DSH 0.2.2-rc.5 split fields and legacy maxBytes", () => {
	const target = imageRequestTarget(null, 4096, 2048);
	assert.equal(target.width, 2048);
	assert.equal(target.height, 1024);
	assert.ok(Number.isInteger(target.maxImageBytes) && target.maxImageBytes > 0);
	assert.ok(Number.isInteger(target.imageTargetBytes) && target.imageTargetBytes > 0);
	assert.ok(target.imageTargetBytes <= target.maxImageBytes);
	assert.equal(target.maxBytes, target.maxImageBytes);

	const unknown = imageRequestTarget(null, undefined, undefined);
	assert.equal(unknown.width, 1);
	assert.equal(unknown.height, 1);
});

test("messageHasImages detects user, tool, and tool-result images while skipping offloaded", () => {
	assert.equal(messageHasImages([{ role: "user", content: [{ type: "text", text: "hi" }] }]), false);
	assert.equal(messageHasImages([{ role: "user", content: [{ type: "image", offloaded: true, attachment: { attachmentId: "1" } }] }]), false);
	assert.equal(messageHasImages([{ role: "user", content: [{ type: "image", attachment: { attachmentId: "1" } }] }]), true);
	assert.equal(messageHasImages([{ role: "tool", content: [{ type: "image", attachment: { attachmentId: "2" } }] }]), true);
	assert.equal(messageHasImages([{ role: "user", content: [{ type: "tool-result", content: [{ type: "image", attachment: { attachmentId: "3" } }] }] }]), true);
});

test("prepareImages reads unique attachments and enforces request budget", async () => {
	let reads = 0;
	const attachments = {
		async readImageRequest(ref) {
			reads += 1;
			return { data: new Uint8Array(100), mediaType: "image/png", width: ref.width ?? 10, height: ref.height ?? 10 };
		}
	};
	const images = await prepareImages(
		{
			messages: [
				{ role: "user", content: [{ type: "image", attachment: { attachmentId: "a", width: 20, height: 10 } }] },
				{ role: "tool", content: [{ type: "image", attachment: { attachmentId: "a", width: 20, height: 10 } }] }
			]
		},
		attachments,
		true
	);
	assert.equal(reads, 1);
	assert.equal(images.size, 1);

	await assert.rejects(
		() => prepareImages(
			{
				messages: [
					{ role: "user", content: [{ type: "image", attachment: { attachmentId: "big1" } }] },
					{ role: "user", content: [{ type: "image", attachment: { attachmentId: "big2" } }] }
				]
			},
			attachments,
			true,
			{ maxRequestBytes: 200 }
		),
		(error) => llmErrorCode(error) === "IMAGE_OFFLOAD_REQUIRED"
			&& /offload the 1 oldest image/.test(error.message)
			&& (error.failure?.offloadImages === undefined || error.failure.offloadImages === 1)
	);
});

test("requestOutputCap and effortLabel apply expected clamps and localization", () => {
	assert.equal(requestOutputCap({ maxTokens: 384000, contextWindow: 1000000 }, { defaultMaxTokens: 32768 }), 32768);
	assert.equal(requestOutputCap({ maxTokens: 4096, contextWindow: 1000000 }, { defaultMaxTokens: 32768 }), 4096);
	assert.equal(requestOutputCap({ maxTokens: 256, contextWindow: 1000000 }, { defaultMaxTokens: 32768 }), 1024);
	assert.equal(effortLabel("high", "zh"), "高");
	assert.equal(effortLabel("high", "en"), "High");
	assert.equal(effortLabel("custom", "en"), "custom");
});

import { buildResolvedModelInfo, buildRetryPolicy } from "../lib/adapter-helpers.js";

test("buildRetryPolicy and buildResolvedModelInfo construct adapter payloads", () => {
	const policy = buildRetryPolicy(5, ["STREAM_CLOSED"]);
	assert.equal(policy.maxRetries, 5);
	assert.ok(policy.retryableCodes.includes("STREAM_CLOSED"));
	const info = buildResolvedModelInfo({
		provider: "demo-plus",
		id: "m1",
		resolved: { name: "Model 1", reasoning: true, efforts: ["low", "high"], input: ["text", "image"] },
		config: { defaultContextWindow: 128000, defaultMaxTokens: 16384 },
		locale: "en"
	});
	assert.equal(info.context.contextWindow, 128000);
	assert.equal(info.reasoning.efforts.length, 3);
	assert.equal(info.reasoning.defaultEffort, "high");
});
