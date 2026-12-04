// `actionFields` for the plugin in `build.ts`, which runs it as a macro when a
// client imports `actionFields` without `with { type: "macro" }`.
// Returns `null` instead of throwing when the Space's actions cannot be read.
// A plain import has never failed a build, and an error here would fail it.

import { actionFields } from "./fields";

export function actionFieldsOrNull(): unknown {
  try {
    return actionFields();
  } catch {
    return null;
  }
}
