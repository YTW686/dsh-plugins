import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { DSH_SUPPORTED_RANGE, assertDshPluginManifest } from "@yumusb/dsh-plugin-kit/testing";

test("package publishes DSH-localized Plus metadata", async () => {
	const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
	assertDshPluginManifest(manifest, {
		name: "dsh-opencode-go-plus",
		icon: "assets/opencode-go-plus.svg"
	});
	const en = JSON.parse(await readFile(new URL("../locale/en.json", import.meta.url), "utf8"));
	const zh = JSON.parse(await readFile(new URL("../locale/zh.json", import.meta.url), "utf8"));
	const icon = await readFile(new URL("../assets/opencode-go-plus.svg", import.meta.url), "utf8");
	const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
	const readmeZh = await readFile(new URL("../README.zh.md", import.meta.url), "utf8");
	const detail = await readFile(new URL("../docs/DETAIL.md", import.meta.url), "utf8");
	const detailZh = await readFile(new URL("../docs/DETAIL.zh.md", import.meta.url), "utf8");

	// Current DSH resolves this resource before loading the plugin. Older DSH
	// ignores it and keeps package.json's English description as its fallback.
	assert.equal(manifest.exports["./locale/*.json"], "./locale/*.json");
	assert.ok(manifest.files.includes("locale/*.json"));
	assert.equal(manifest.icon, "assets/opencode-go-plus.svg");
	assert.ok(manifest.files.includes("assets/*.svg"));
	assert.match(icon, /^<svg\b/);
	assert.ok(Buffer.byteLength(icon, "utf8") <= 256 * 1024);
	// Keep the assertion release-agnostic: release.sh runs tests before the
	// version bump, so a hard-coded version would fail on the next release.
	assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
	assert.equal(typeof manifest.description, "string");
	assert.equal(manifest.engines.node, ">=22.19.0");
	// DSH >= 0.2 decides from `engines.dsh` alone and keeps peerDependencies aligned.
	assert.equal(manifest.engines.dsh, DSH_SUPPORTED_RANGE);
	const dshPeerRange = DSH_SUPPORTED_RANGE;
	for (const peer of [
		"@deepseek-ai/dsh-credentials",
		"@deepseek-ai/dsh-launch-environment",
		"@deepseek-ai/dsh-llm"
	]) {
		assert.equal(manifest.peerDependencies[peer], dshPeerRange);
	}
	assert.equal(en.meta.title, "OpenCode GO Plus");
	assert.equal(en.meta.detail, "docs/DETAIL.md");
	assert.equal(zh.meta.detail, "docs/DETAIL.zh.md");
	assert.ok(manifest.files.includes("docs"));
	assert.ok(Buffer.byteLength(detail, "utf8") <= 1024 * 1024);
	assert.ok(Buffer.byteLength(detailZh, "utf8") <= 1024 * 1024);
	assert.match(detail, /^> Unofficial community plugin/);
	assert.match(detail, /## Features/);
	assert.match(detail, /Sign in to OpenCode/);
	assert.doesNotMatch(detail, /[\u4e00-\u9fff]/);
	assert.match(detailZh, /^> 非官方社区插件/);
	assert.match(detailZh, /## 核心特性/);
	assert.match(detailZh, /登录 OpenCode 账号/);
	assert.doesNotMatch(detailZh, /<a\s|<img\s/);
	assert.match(en.meta.description, /Sign in to your OpenCode account/);
	assert.equal(zh.meta.description, "将 OpenCode GO 作为独立 LLM 提供商使用；支持在浏览器登录 OpenCode 账号并自动续期、配置网关和启用的模型，并在侧边栏显示套餐用量，不会改动 llm-pi-ai。");
	assert.match(import.meta.resolve("dsh-opencode-go-plus/locale/zh.json"), /locale\/zh\.json$/);
	assert.match(readme, /## DSH compatibility/);
	assert.match(readme, /`0\.1\.0-rc\.8`/);
	assert.match(readme, /`0\.1\.7-alpha\.1`/);
	assert.match(readme, /`0\.1\.7-alpha\.2`/);
	assert.match(readme, /`0\.2\.1-rc\.2`/);
	assert.match(readme, /Node\.js ≥ 22\.19\.0/);
	assert.match(readmeZh, /## DSH 兼容性/);
	assert.match(readmeZh, /`0\.1\.0-rc\.8`/);
	assert.match(readmeZh, /`0\.2\.1-rc\.2`/);
	assert.match(readmeZh, /Node\.js ≥ 22\.19\.0/);
});
