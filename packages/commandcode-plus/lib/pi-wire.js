// @ts-check
/**
 * The wire layer, delegated to `@yumusb/dsh-plugin-kit/pi-wire` with Command Code's
 * Go-plan `upgrade_required` remedy hint appended to terminal errors.
 *
 * @module dsh-commandcode-plus/pi-wire
 */

import {
	SUPPORTED_PROTOCOLS,
	classifyPiAiError,
	endpointFor,
	mapStopReason as kitMapStopReason,
	mapUsage,
	streamVia as kitStreamVia,
	toPiContext as kitToPiContext,
	toPiModel
} from "@yumusb/dsh-plugin-kit/pi-wire";

export { SUPPORTED_PROTOCOLS, classifyPiAiError, endpointFor, mapUsage, toPiModel };

/**
 * Convert the DSH conversation into pi-ai's `Context` using this plugin's default provider id.
 * @param {{ options: any, images: any, api?: string, provider?: string }} input
 */
export function toPiContext({ options, images, api, provider = "dsh-commandcode-plus" }) {
	return kitToPiContext({ options, images, api, provider });
}

const PLAN_HINT = ' (Command Code Go plan has no Provider API access: set `channel` to "alpha" / Go 套餐没有 Provider API 权限，请把 channel 改为 alpha)';

/**
 * Append the Go-plan remedy to an entitlement refusal so the user is not left
 * staring at `upgrade_required` with no next step.
 * @param {string} message
 */
function withPlanHint(message) {
	return /upgrade_required|api access/i.test(message) && !message.includes("channel") ? message + PLAN_HINT : message;
}

/**
 * Map pi-ai's terminal message to a harness finish reason with Command Code's plan hint.
 * @param {any} message
 * @param {number} contextWindow
 */
export function mapStopReason(message, contextWindow) {
	return kitMapStopReason(message, contextWindow, { formatErrorMessage: withPlanHint });
}

/**
 * Drive one model call through pi-ai and translate its events into harness chunks.
 * @param {{ model: any, context: any, options: any }} input
 */
export function streamVia({ model, context, options }) {
	return kitStreamVia({ model, context, options, formatErrorMessage: withPlanHint });
}
