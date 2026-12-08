/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// Base UI reads text direction from a DirectionProvider and assumes
// left-to-right without one, so a slider, segmented control or radio group
// would drag and arrow-key the wrong way in Arabic or Hebrew. The scope reads
// the page's direction, as a native control does.
import { useLayoutEffect, useState, type ReactElement, type ReactNode } from "react";
import { DirectionProvider } from "@hatch/base-ui/direction-provider";

type Direction = "ltr" | "rtl";

function pageDirection(): Direction {
  if (typeof document === "undefined") return "ltr";
  return getComputedStyle(document.documentElement).direction === "rtl" ? "rtl" : "ltr";
}

export function DirectionScope({ children }: { children: ReactNode }): ReactElement {
  const [direction, setDirection] = useState<Direction>(pageDirection);
  useLayoutEffect(() => setDirection(pageDirection()), []);
  return <DirectionProvider direction={direction}>{children}</DirectionProvider>;
}
