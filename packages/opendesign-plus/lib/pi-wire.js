// @ts-check
/**
 * The wire layer, delegated to `@yumusb/dsh-plugin-kit/pi-wire`.
 * @module dsh-opendesign-plus/pi-wire
 */

import {
	SUPPORTED_PROTOCOLS,
	classifyPiAiError,
	endpointFor,
	mapStopReason,
	mapUsage,
	streamVia,
	toPiContext as kitToPiContext,
	toPiModel as kitToPiModel
} from "@yumusb/dsh-plugin-kit/pi-wire";

export { SUPPORTED_PROTOCOLS, classifyPiAiError, endpointFor, mapStopReason, mapUsage, streamVia };

/**
 * Build the pi-ai model descriptor using OpenDesign's 1 MiB default context window.
 * @param {{ id: string, resolved: any, baseURL: string, provider: string, defaultContextWindow?: number }} input
 */
export function toPiModel({ id, resolved, baseURL, provider, defaultContextWindow = 1048576 }) {
	return kitToPiModel({ id, resolved, baseURL, provider, defaultContextWindow });
}

/**
 * Convert the DSH conversation into pi-ai's `Context` using this plugin's default provider id.
 * @param {{ options: any, images: any, api?: string, provider?: string }} input
 */
export function toPiContext({ options, images, api, provider = "dsh-opendesign-plus" }) {
	return kitToPiContext({ options, images, api, provider });
}
