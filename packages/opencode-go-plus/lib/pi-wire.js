// @ts-check
/**
 * The wire layer, delegated to `@yumusb/dsh-plugin-kit/pi-wire`.
 * @module dsh-opencode-go-plus/pi-wire
 */

import {
	SUPPORTED_PROTOCOLS,
	classifyPiAiError,
	endpointFor,
	mapStopReason,
	mapUsage,
	streamVia,
	toPiContext as kitToPiContext,
	toPiModel
} from "@yumusb/dsh-plugin-kit/pi-wire";

export { SUPPORTED_PROTOCOLS, classifyPiAiError, endpointFor, mapStopReason, mapUsage, streamVia, toPiModel };

/**
 * Convert the DSH conversation into pi-ai's `Context` using this plugin's default provider id.
 * @param {{ options: any, images: any, api?: string, provider?: string }} input
 */
export function toPiContext({ options, images, api, provider = "dsh-opencode-go-plus" }) {
	return kitToPiContext({ options, images, api, provider });
}
