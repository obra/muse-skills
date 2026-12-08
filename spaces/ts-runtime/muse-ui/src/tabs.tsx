/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Tabs as BaseTabs } from "@hatch/base-ui/tabs";
import { Glyph, type IconSource } from "./glyph.js";
import { DirectionScope } from "./direction.js";
import { cx, ELEVATION_1, FOCUS_RING } from "./styles.js";
import { SEGMENT, SEGMENT_COMPACT, SEGMENT_TRACK } from "./toggle-group.js";

export type TabsProps = {
  /** `Tabs.Tab` elements, one per view. */
  children: ReactNode;
  value?: string;
  /** The tab open at first; the first tab when omitted. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** The tab list's accessible name. */
  label?: string;
  /** Let the tabs take only the width of their labels instead of sharing the row. */
  compact?: boolean;
  className?: string;
};

export type TabsTabProps = {
  value: string;
  /** The tab's label. */
  label: ReactNode;
  /** A glyph from `@space/icons` before the label. */
  icon?: IconSource;
  disabled?: boolean;
  /** The view this tab shows. */
  children?: ReactNode;
};

// The chosen tab's pill slides between tabs, as HatchSegmentedToggle's does;
// it is Base UI's Tabs.Indicator, sized from the active tab's box.
const INDICATOR = cx(
  "absolute top-(--active-tab-top) left-(--active-tab-left) h-(--active-tab-height) w-(--active-tab-width) rounded-full bg-background transition-[left,width] duration-200 ease-out motion-reduce:transition-none dark:bg-foreground/12",
  ELEVATION_1,
);
const TAB = "z-[1] data-active:[&>[data-segment-icon]]:text-foreground";
// A divider before an unselected tab that follows another unselected tab.
const TAB_DIVIDER =
  "[&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:absolute [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:-start-px [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:top-1/2 [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:h-4 [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:w-px [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:-translate-y-1/2 [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:bg-border [&:not([data-active]):not([data-active]+*):not(:first-of-type)]:before:content-['']";

/** One view of `Tabs`: its label in the tab list, its children in the panel. Renders nothing on its own. */
function TabsTab(_props: TabsTabProps): ReactElement | null {
  return null;
}

/**
 * Views of one screen that the user switches between, with the tab list as a
 * segmented control above the open view. Each child is a `Tabs.Tab` with
 * its `value`, `label` and content. Arrow keys move between tabs.
 *
 * @guidance Views of one screen that the user switches between, such as
 * Overview and Activity: `Tabs.Tab` children with a `value`, a `label` and the
 * view as their children. For an app's top-level sections use `TabBar`; to
 * pick a value, use `ToggleGroup`.
 * @category Navigation
 */
function TabsRoot({
  children,
  value,
  defaultValue,
  onValueChange,
  label,
  compact = false,
  className,
}: TabsProps): ReactElement {
  const tabs = Children.toArray(children).filter(
    (child): child is ReactElement<TabsTabProps> => isValidElement(child) && child.type === TabsTab,
  );
  return (
    <DirectionScope>
    <BaseTabs.Root
      value={value}
      defaultValue={defaultValue ?? (value === undefined ? tabs[0]?.props.value : undefined)}
      onValueChange={onValueChange == null ? undefined : (next) => onValueChange(String(next))}
      className={cx("flex w-full flex-col gap-4", className)}
    >
      <BaseTabs.List
        aria-label={label}
        className={cx(SEGMENT_TRACK, "relative", compact ? "max-w-full self-start overflow-x-auto" : "flex w-full")}
      >
        <BaseTabs.Indicator className={INDICATOR} />
        {tabs.map((tab) => (
          <BaseTabs.Tab
            key={tab.props.value}
            value={tab.props.value}
            disabled={tab.props.disabled}
            className={cx(SEGMENT, TAB, TAB_DIVIDER, compact ? SEGMENT_COMPACT : "flex-1")}
          >
            {tab.props.icon == null ? null : (
              <span data-segment-icon="" className="flex">
                <Glyph glyph={tab.props.icon} box={20} />
              </span>
            )}
            <span className="truncate">{tab.props.label}</span>
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
      {tabs.map((tab) => (
        <BaseTabs.Panel key={tab.props.value} value={tab.props.value} className={cx("rounded-[12px]", FOCUS_RING)}>
          {tab.props.children}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
    </DirectionScope>
  );
}

export const Tabs = Object.assign(TabsRoot, { Tab: TabsTab });
