/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// The tooltip IconButton and Toolbar show: Base UI Tooltip on Hatch's
// tooltip look (HatchTooltip: blur surface, caption-1, 8px corners) after
// Hatch's 500 ms hover delay.
import type { ReactElement } from "react";
import { Tooltip } from "@hatch/base-ui/tooltip";
import { TOOLTIP } from "./styles.js";

export function withTooltip(trigger: ReactElement, text: string | undefined, delay = 500): ReactElement {
  if (text == null || text === "") return trigger;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={trigger} delay={delay} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} collisionPadding={8} className="z-60">
          <Tooltip.Popup className={TOOLTIP}>{text}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
