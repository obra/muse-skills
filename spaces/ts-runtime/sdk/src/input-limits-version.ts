// Kept in its own file for two reasons. The client build and the worker's
// client validation both import it, so the number is written once. And no page
// imports this file, so the number is not bundled into any page.

/** First `platformVersion` whose Spaces must read input limits from the request schema. */
export const SCHEMA_INPUT_LIMITS_VERSION = 29;
