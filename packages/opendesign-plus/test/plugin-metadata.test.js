import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertDshPluginManifest } from "@yumusb/dsh-plugin-kit/testing";

const DSH_RANGE = ">=0.1.0-rc.8 <0.5.0-0";

/** Parse a plain semver string into numeric core parts and prerelease identifiers. */
function versionParts(version) {
	const [core, ...prerelease] = version.split("-");
	return { core: core.split(".").map(Number), prerelease: prerelease.length > 0 ? prerelease.join("-").split(".") : [] };
}

/** Semver precedence for the two-sided range used by engines.dsh (includePrerelease). */
function compareVersions(a, b) {
	const left = versionParts(a);
	const right = versionParts(b);
	for (let index = 0; index < 3; index += 1) {
		if (left.core[index] !== right.core[index]) return left.core[index] - right.core[index];
	}
	if (left.prerelease.length === 0 || right.prerelease.length === 0) {
		return right.prerelease.length - left.prerelease.length;
	}
	const length = Math.max(left.prerelease.length, right.prerelease.length);
	for (let index = 0; index < length; index += 1) {
		const x = left.prerelease[index];
		const y = right.prerelease[index];
		if (x === undefined) return -1;
		if (y === undefined) return 1;
		if (x === y) continue;
		const xNumeric = /^\d+$/.test(x);
		const yNumeric = /^\d+$/.test(y);
		if (xNumeric && yNumeric) return Number(x) - Number(y);
		if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
		return x < y ? -1 : 1;
	}
	return 0;
}

test("package publishes DSH-localized OpenDesign metadata", async () => {
	const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
	assertDshPluginManifest(manifest, {
		name: "dsh-opendesign-plus",
		icon: "assets/opendesign-plus.svg",
		expectedDshRange: DSH_RANGE
	});
	const en = JSON.parse(await readFile(new URL("../locale/en.json", import.meta.url), "utf8"));
	const zh = JSON.parse(await readFile(new URL("../locale/zh.json", import.meta.url), "utf8"));
	const icon = await readFile(new URL("../assets/opendesign-plus.svg", import.meta.url), "utf8");
	const detail = await readFile(new URL("../docs/DETAIL.md", import.meta.url), "utf8");
	const detailZh = await readFile(new URL("../docs/DETAIL.zh.md", import.meta.url), "utf8");

	assert.match(icon, /^<svg\b/);
	assert.ok(Buffer.byteLength(icon, "utf8") <= 256 * 1024);
	assert.equal(en.meta.title, "OpenDesign Plus");
	assert.equal(zh.meta.title, "OpenDesign Plus");
	assert.equal(en.meta.detail, "docs/DETAIL.md");
	assert.equal(zh.meta.detail, "docs/DETAIL.zh.md");
	assert.ok(manifest.files.includes("docs"));
	assert.ok(Buffer.byteLength(detail, "utf8") <= 1024 * 1024);
	assert.ok(Buffer.byteLength(detailZh, "utf8") <= 1024 * 1024);
	assert.match(detail, /^> Unofficial community plugin/);
	assert.match(detail, /## Features/);
	assert.match(detail, /device sign-in/);
	assert.doesNotMatch(detail, /[\u4e00-\u9fff]/);
	assert.match(detailZh, /^> 非官方社区插件/);
	assert.match(detailZh, /## 核心特性/);
	assert.match(detailZh, /登录 OpenDesign 账号/);
	assert.doesNotMatch(detailZh, /<a\s|<img\s/);
	assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
	assert.match(import.meta.resolve("dsh-opendesign-plus/locale/zh.json"), /locale\/zh\.json$/);
});

test("declared DSH range accepts 0.4.0 alpha and rc releases and still excludes 0.5.0", async () => {
	const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
	const range = manifest.engines.dsh;
	const match = /^>=(\S+) <(\S+)$/.exec(range);
	assert.ok(match, `engines.dsh must stay a two-sided range, got ${range}`);
	const lower = match[1];
	const upper = match[2];
	assert.ok(compareVersions("0.4.0-alpha.1", lower) >= 0, `0.4.0-alpha.1 must satisfy ${range}`);
	assert.ok(compareVersions("0.4.0-alpha.1", upper) < 0, `0.4.0-alpha.1 must satisfy ${range}`);
	assert.ok(compareVersions("0.4.0-rc.1", lower) >= 0, `0.4.0-rc.1 must satisfy ${range}`);
	assert.ok(compareVersions("0.4.0-rc.1", upper) < 0, `0.4.0-rc.1 must satisfy ${range}`);
	assert.ok(compareVersions("0.3.0-rc.2", lower) >= 0 && compareVersions("0.3.0-rc.2", upper) < 0, "older supported hosts stay accepted");
	assert.ok(compareVersions("0.5.0-alpha.1", upper) >= 0, "the next minor line stays outside the declared range");
});
