// @ts-check
/**
 * Shared visual contract for the `dsh-*-plus` settings cards.
 *
 * The browser bundles are hand-authored and cannot import workspace modules at
 * runtime, so each client embeds the CSS produced here. `pnpm sync:ui` writes
 * the generated block into every client bundle; the client tests assert that
 * the embedded copy still matches this source of truth.
 *
 * Keep every colour on a DSH theme token so the cards follow the host in both
 * light and dark mode.
 *
 * @module @yumusb/dsh-plugin-kit/client-theme
 */

/** Per-plugin prefix used for settings-card class names. */
export const CARD_PREFIXES = Object.freeze({
	commandcode: "ccgp",
	opencode: "ocgp",
	opendesign: "odp"
});

/**
 * Render the shared settings-card stylesheet for one class prefix.
 *
 * Class suffixes form one canonical set shared by all three cards:
 * card/head/title/desc, section/section-head/section-title, label/hint/line,
 * ok/err/warn, row/col, field-group/field, btn/primary/link, check, options,
 * pending/code, toolbar/list/cand, tag and usage/window/bar.
 *
 * @param {string} prefix - lowercase class prefix, e.g. `"ccgp"`.
 * @returns {string} one CSS rule per line, newline-separated.
 */
export function cardCss(prefix) {
	if (typeof prefix !== "string" || !/^[a-z][a-z0-9]*$/.test(prefix)) {
		throw new TypeError("cardCss(prefix): prefix must be lowercase alphanumeric");
	}
	const p = prefix;
	return [
		// ── shell & typography ──
		`.${p}-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;list-style:none;background:var(--dsw-alias-bg-layer-3);padding:14px 16px;display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;box-sizing:border-box;min-width:0}`,
		`.${p}-head{display:flex;flex-direction:column;gap:4px;min-width:0}`,
		`.${p}-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}`,
		`.${p}-title{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}`,
		`.${p}-desc{margin:0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}`,
		`.${p}-badge{display:inline-flex;align-items:center;box-sizing:border-box;min-height:18px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:500;line-height:16px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);white-space:nowrap}`,
		`.${p}-section{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}`,
		`.${p}-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;min-width:0}`,
		`.${p}-section-title{margin:0;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0;color:var(--dsw-alias-label-primary)}`,
		`.${p}-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}`,
		`.${p}-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}`,
		`.${p}-line{margin:0;padding:2px 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}`,
		`.${p}-ok{color:var(--dsw-alias-state-success-primary)}`,
		`.${p}-err{color:var(--dsw-alias-state-error-primary)}`,
		`.${p}-warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}`,
		// ── layout & form controls ──
		`.${p}-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;row-gap:8px;min-width:0}`,
		`.${p}-row-top{align-items:flex-start}`,
		`.${p}-col{display:flex;flex-direction:column;gap:8px;min-width:0}`,
		`.${p}-field-group{flex:1 1 220px;min-width:min(180px,100%);max-width:100%;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}`,
		`.${p}-field-group.${p}-field-grow{flex:2 1 320px}`,
		`.${p}-field-group.${p}-field-compact{flex:1 1 200px;max-width:320px}`,
		`.${p}-field{flex:1 1 180px;min-width:min(180px,100%);max-width:100%;box-sizing:border-box;height:32px;padding:0 10px;font:inherit;font-size:13px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}`,
		`.${p}-field-group>.${p}-field{flex:0 0 auto;width:100%;min-width:0}`,
		`.${p}-select-wrap{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:min(180px,100%);max-width:100%}`,
		`.${p}-field-group>.${p}-select-wrap{flex:0 0 auto;width:100%}`,
		`.${p}-select-wrap>.${p}-field{appearance:none;-webkit-appearance:none;width:100%;min-width:0;padding-right:32px;padding-top:0;padding-bottom:0;line-height:30px;cursor:pointer}`,
		`.${p}-select-wrap>.${p}-field:disabled{cursor:default}`,
		`.${p}-select-wrap::after{content:"";position:absolute;right:12px;top:50%;width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:translateY(-65%) rotate(45deg);pointer-events:none}`,
		`.${p}-field:disabled{opacity:.5}`,
		`.${p}-field:focus-visible,.${p}-btn:focus-visible,.${p}-link:focus-visible,.${p}-chip:focus-visible,.${p}-seg-btn:focus-visible,.${p}-check input:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}`,
		`.${p}-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:32px;font:inherit;cursor:pointer;border-radius:16px;padding:0 14px;font-size:13px;line-height:20px;text-align:center;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);background:none;text-decoration:none}`,
		`.${p}-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${p}-btn:disabled{opacity:.5;cursor:default}`,
		`.${p}-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}`,
		`.${p}-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}`,
		`.${p}-link{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;text-decoration:none}`,
		`.${p}-link:hover:not(:disabled){color:var(--dsw-alias-label-primary)}`,
		`.${p}-link:disabled{opacity:.4;cursor:default}`,
		`.${p}-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);cursor:default}`,
		`.${p}-check:has(input:not(:disabled)){cursor:pointer}`,
		`.${p}-check input{flex:none;margin:0}`,
		// ── radio option cards (Command Code channel picker) ──
		`.${p}-options{display:flex;flex-direction:column;gap:8px}`,
		`.${p}-option{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:8px 10px;cursor:default;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}`,
		`.${p}-option:has(input:not(:disabled)){cursor:pointer}`,
		`.${p}-option:hover:has(input:not(:disabled)){background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${p}-option[data-selected="true"]{border-color:var(--dsw-alias-button-primary-fill)}`,
		`.${p}-option input{margin-top:3px;flex:none}`,
		`.${p}-option-body{display:flex;flex-direction:column;gap:2px;min-width:0}`,
		`.${p}-option-title{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);font-weight:500;display:flex;align-items:center;gap:6px;flex-wrap:wrap}`,
		`.${p}-option-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary)}`,
		// ── device / browser sign-in pending panel ──
		`.${p}-pending{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}`,
		`.${p}-code-box{display:flex;align-items:center;gap:8px;flex-wrap:wrap}`,
		`.${p}-code{font-family:var(--ds-font-family-code);font-size:14px;font-weight:600;letter-spacing:.08em;user-select:all;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}`,
		// ── model toolbar, list & rows ──
		`.${p}-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}`,
		`.${p}-toolbar-actions{display:inline-flex;align-items:center;gap:10px;margin-left:auto}`,
		`.${p}-count{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}`,
		`.${p}-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden}`,
		`.${p}-seg-btn{box-sizing:border-box;height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:none;border-radius:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}`,
		`.${p}-seg-btn+.${p}-seg-btn{border-left:1px solid var(--dsw-alias-border-l2)}`,
		`.${p}-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${p}-seg-btn[aria-pressed="true"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}`,
		`.${p}-seg-btn[aria-pressed="true"]:hover{background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}`,
		`.${p}-seg-btn:focus-visible{outline-offset:-2px}`,
		`.${p}-chip{box-sizing:border-box;min-height:26px;padding:0 10px;font:inherit;font-size:12px;line-height:24px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}`,
		`.${p}-chip:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${p}-chip:disabled{opacity:.5;cursor:default}`,
		`.${p}-chip[aria-pressed="true"]{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}`,
		`.${p}-chip[aria-pressed="true"]:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);color:var(--dsw-alias-label-primary-foreground)}`,
		`.${p}-list{display:flex;flex-direction:column;gap:1px;margin:0;padding:4px;list-style:none;max-height:min(340px,42vh);overflow-y:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;box-sizing:border-box}`,
		`.${p}-cand{border-radius:6px;display:flex;align-items:flex-start;gap:8px;padding:5px 8px;cursor:pointer;min-width:0}`,
		`.${p}-cand:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${p}-cand input{flex:none;margin-top:2px}`,
		`.${p}-cand-body{flex:1;min-width:0}`,
		`.${p}-cand-name{font-size:13px;line-height:17px;color:var(--dsw-alias-label-primary);font-weight:500;overflow-wrap:anywhere}`,
		`.${p}-cand-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}`,
		`.${p}-cand-key{font-family:var(--ds-font-family-code)}`,
		`.${p}-tag{display:inline-block;margin-left:6px;padding:0 5px;border-radius:4px;font-size:10px;line-height:15px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-tertiary);vertical-align:middle}`,
		// ── inline account-usage details (OpenDesign) ──
		`.${p}-usage{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);min-width:0}`,
		`.${p}-window{display:flex;flex-direction:column;gap:3px;margin:2px 0}`,
		`.${p}-window-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}`,
		`.${p}-bar{height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden;min-width:120px}`,
		`.${p}-bar>span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary)}`
	].join("\n");
}

/**
 * Existing sidebar-widget class names per plugin. They are kept stable because
 * installed bundles and tests already address these selectors, while every
 * visual rule is generated from the same template below.
 */
export const USAGE_WIDGET_CLASSES = Object.freeze({
	commandcode: Object.freeze({
		widget: "ccgw-widget",
		head: "ccgw-head",
		title: "ccgw-title",
		refresh: "ccgw-refresh",
		rows: "ccgw-rows",
		row: "ccgw-row",
		label: "ccgw-row-label",
		meta: "ccgw-barline",
		track: "ccgw-track",
		fill: "ccgw-fill",
		when: "ccgw-when",
		err: "ccgw-err",
		note: "ccgw-note",
		plan: "ccgw-plan",
		rail: "ccgw-rail"
	}),
	opencode: Object.freeze({
		widget: "ocgp-uw",
		head: "ocgp-uw-head",
		title: "ocgp-uw-title",
		refresh: "ocgp-uw-refresh",
		row: "ocgp-uw-row",
		label: "ocgp-uw-label",
		meta: "ocgp-uw-meta",
		track: "ocgp-uw-track",
		fill: "ocgp-uw-fill",
		when: "ocgp-uw-when",
		err: "ocgp-uw-err",
		note: "ocgp-uw-note",
		rail: "ocgp-uw-rail"
	}),
	opendesign: Object.freeze({
		widget: "odsw-widget",
		head: "odsw-head",
		title: "odsw-title",
		refresh: "odsw-refresh",
		row: "odsw-row",
		label: "odsw-row-label",
		meta: "odsw-barline",
		track: "odsw-track",
		fill: "odsw-fill",
		when: "odsw-when",
		err: "odsw-err",
		note: "odsw-note",
		ok: "odsw-ok",
		rail: "odsw-rail"
	})
});

/**
 * Render the shared sidebar usage-widget stylesheet for one plugin.
 *
 * All three widgets follow the same compact footer layout: title + refresh
 * header, label/percentage line, thin 5px progress track with countdown, and a
 * 36px rail badge using the same warn/critical colour thresholds. Provider
 * specifics (CC plan footer, OpenDesign reset-card controls) are appended in
 * the same visual language.
 *
 * @param {"commandcode"|"opencode"|"opendesign"} kind
 * @returns {string} one CSS rule per line, newline-separated.
 */
export function usageWidgetCss(kind) {
	const m = USAGE_WIDGET_CLASSES[kind];
	if (m === undefined) throw new TypeError(`usageWidgetCss(kind): unknown plugin ${String(kind)}`);
	const lines = [
		`.${m.widget}{box-sizing:border-box;width:100%;min-width:0;padding:6px 6px 4px;display:flex;flex-direction:column;gap:4px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-variant-numeric:tabular-nums}`,
		`.${m.widget}:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
		`.${m.head}{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;font-size:12px;font-weight:600;line-height:18px}`,
		`.${m.title}{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-weight:600}`,
		`.${m.refresh}{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}`,
		`.${m.refresh}:hover:not(:disabled){color:var(--dsw-alias-label-primary)}`,
		`.${m.refresh}:disabled{opacity:.45;cursor:default}`,
		`.${m.row}{display:flex;flex-direction:column;gap:3px;min-width:0}`,
		`.${m.label}{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary)}`,
		`.${m.label}>:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}`,
		`.${m.label} b{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}`,
		`.${m.meta}{display:flex;align-items:center;gap:6px;min-width:0}`,
		`.${m.track}{flex:1 1 auto;min-width:0;box-sizing:border-box;height:5px;border-radius:3px;background:var(--dsw-alias-border-l2);overflow:hidden}`,
		`.${m.fill}{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary);transition:width .4s ease}`,
		`.${m.fill}.warn{background:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}`,
		`.${m.fill}.crit{background:var(--dsw-alias-state-error-primary)}`,
		`.${m.when}{flex:none;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}`,
		`.${m.err}{color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
		`.${m.note}{color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`,
		`.${m.rail}{box-sizing:border-box;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:10px;font-weight:700;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover);font-variant-numeric:tabular-nums;cursor:default}`,
		`.${m.rail}.warn{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-warn-primary,#c98a00))}`,
		`.${m.rail}.crit{color:var(--dsw-alias-state-error-primary)}`,
		`.${m.refresh}:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}`
	];
	if (m.rows !== undefined) {
		lines.push(`.${m.rows}{display:flex;flex-direction:column;gap:4px;min-width:0}`);
	}
	if (m.plan !== undefined) {
		lines.push(`.${m.plan}{display:block;min-width:0;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:10px;line-height:14px;font-weight:400}`);
	}
	if (m.ok !== undefined) {
		lines.push(`.${m.ok}{color:var(--dsw-alias-state-success-primary);font-size:10px;line-height:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
	}
	if (kind === "opendesign") {
		lines.push(
			".odsw-resets{display:flex;flex-direction:column;gap:4px;margin-top:2px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l2);min-width:0}",
			".odsw-resets-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;min-width:0}",
			".odsw-resets-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}",
			".odsw-resets-count{flex:none;font-weight:500;color:var(--dsw-alias-label-primary)}",
			".odsw-resets-meta{display:flex;align-items:center;gap:6px;min-width:0}",
			".odsw-resets-expiry{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
			".odsw-resets-use{flex:none;cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
			".odsw-resets-use:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
			".odsw-resets-use:disabled{opacity:.45;cursor:default}",
			".odsw-resets-confirm-btn{flex:none;box-sizing:border-box;height:24px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:none;padding:0 10px;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:20px}",
			".odsw-resets-confirm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}",
			".odsw-resets-confirm-btn:disabled{opacity:.45;cursor:default}",
			".odsw-resets-cancel{cursor:pointer;border:none;background:none;padding:0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:18px}",
			".odsw-resets-cancel:hover:not(:disabled){color:var(--dsw-alias-label-primary)}",
			".odsw-resets-confirm{display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-secondary);font-size:10px;line-height:14px}",
			".odsw-resets-buttons{display:flex;align-items:center;gap:8px}",
			".odsw-resets-use:focus-visible,.odsw-resets-confirm-btn:focus-visible,.odsw-resets-cancel:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill);outline-offset:2px}"
		);
	}
	return lines.join("\n");
}
