// The root of every kit widget. It fills the box the host gave the widget,
// keeps the host's margin, clips, and never scrolls; on a round watch it keeps
// content inside the circle. It stays transparent, so the host's standard
// surface shows, unless `surface` asks for the Space's own. Layouts read the size of the box they are drawn
// in from it: the whole widget here, or the detail beside a photo inside
// PhotoWithDetail, which gives that region its own size.

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { measureWidgetSize } from "./host";
import type { WidgetSize } from "./host";

export interface WidgetBox {
  width: number;
  height: number;
}

const SizeContext = createContext<WidgetSize>("small");
const BoxContext = createContext<WidgetBox>({ width: 168, height: 168 });

/** The size class of the box a layout is drawn in: `small` (a square about
 *  168 wide), `medium` (wide and short), `large` (wide and tall), `watch`, or
 *  `watch_round`. Lay out for the class and let CSS fill the real box. */
export function useWidgetSize(): WidgetSize {
  return useContext(SizeContext);
}

/** The box a layout is drawn in, in CSS pixels, margins included: the whole
 *  widget, or a region of it such as the detail beside a photo. */
export function useWidgetBox(): WidgetBox {
  return useContext(BoxContext);
}

/** The height of that box, for a layout that fits as many rows as there is
 *  room for. */
export function useWidgetHeight(): number {
  return useContext(BoxContext).height;
}

/** Gives the layouts inside a region of the widget that region's size, so a
 *  layout placed beside a photo lays out for the room it has. */
export function WidgetArea({ size, box, children }: { size: WidgetSize; box: WidgetBox; children: ReactNode }) {
  return (
    <SizeContext.Provider value={size}>
      <BoxContext.Provider value={box}>{children}</BoxContext.Provider>
    </SizeContext.Provider>
  );
}

export function WidgetFrame({
  surface = false,
  children,
}: {
  /** Paint the Space's own surface (--space-surface) behind the widget, for a
   *  design that needs one. Without it the page stays transparent and the
   *  host's standard surface shows. */
  surface?: boolean;
  children: ReactNode;
}) {
  const [size, setSize] = useState<WidgetSize>(measureWidgetSize);
  const [box, setBox] = useState<WidgetBox>(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const update = (): void => {
      setSize(measureWidgetSize());
      setBox({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return (
    <WidgetArea size={size} box={box}>
      <div
        className="widget-frame"
        data-widget-frame=""
        data-widget-size={size}
        data-widget-surface={surface || undefined}
      >
        {children}
      </div>
    </WidgetArea>
  );
}
