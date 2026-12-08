/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement } from "react";
import { Separator as BaseSeparator } from "@hatch/base-ui/separator";
import { cx } from "./styles.js";

export type SeparatorProps = {
  /** `horizontal` (default) or `vertical`, which takes the height of its row. */
  orientation?: "horizontal" | "vertical";
  className?: string;
};

/**
 * A 1px hairline in the border color that divides parts of the content.
 *
 * @guidance A hairline between parts of the content that need no heading.
 * @category Structure
 */
export function Separator({ orientation = "horizontal", className }: SeparatorProps): ReactElement {
  return (
    <BaseSeparator
      orientation={orientation}
      className={cx("shrink-0 bg-border", orientation === "vertical" ? "w-px self-stretch" : "h-px w-full", className)}
    />
  );
}
