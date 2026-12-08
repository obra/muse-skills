/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Accordion as BaseAccordion } from "@hatch/base-ui/accordion";
import { Glyph, type IconSource } from "./glyph.js";
import { ChevronDownGlyph } from "./glyphs.js";
import { cx } from "./styles.js";

export type AccordionProps = {
  /** `Accordion.Item` elements. */
  children: ReactNode;
  /** Let several items be open at once. */
  multiple?: boolean;
  /** The values of the items open at first. */
  defaultValue?: readonly string[];
  value?: readonly string[];
  onValueChange?: (value: string[]) => void;
  className?: string;
};

export type AccordionItemProps = {
  /** Identifies the item in `value` and `defaultValue`. */
  value?: string;
  /** The heading that opens and closes it. */
  label: ReactNode;
  /** Secondary text under the label, as HatchCollapsible's. */
  description?: ReactNode;
  /** A glyph from `@space/icons` before the label. */
  icon?: IconSource;
  disabled?: boolean;
  /** What opens under the heading. */
  children?: ReactNode;
};

/**
 * Sections the user opens one at a time (or several, with `multiple`), each a
 * heading row with a caret over its content, a hairline between them.
 *
 * @guidance Sections the user opens one at a time, such as FAQs or details
 * most people skip: `Accordion.Item` children with a `label` and the content
 * as their children. `multiple` lets several stay open.
 * @category Structure
 */
function AccordionRoot({ children, multiple = false, defaultValue, value, onValueChange, className }: AccordionProps): ReactElement {
  return (
    <BaseAccordion.Root
      multiple={multiple}
      defaultValue={defaultValue == null ? undefined : [...defaultValue]}
      value={value == null ? undefined : [...value]}
      onValueChange={onValueChange == null ? undefined : (next) => onValueChange(next.map(String))}
      className={cx("flex w-full flex-col", className)}
    >
      {children}
    </BaseAccordion.Root>
  );
}

// After HatchCollapsible: no fill on the trigger, so the divider between
// items stays whole; a 14px label, a 20px chevron, and a panel that fades
// and grows.
function AccordionItem({ value, label, description, icon, disabled, children }: AccordionItemProps): ReactElement {
  return (
    <BaseAccordion.Item value={value} disabled={disabled} className="border-b border-border last:border-b-0">
      <BaseAccordion.Header className="m-0">
        <BaseAccordion.Trigger
          className="group flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-[12px] py-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-disabled:cursor-not-allowed data-disabled:opacity-50"
        >
          {icon == null ? null : <Glyph glyph={icon} box={20} className="text-muted-foreground" />}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-subheadline">{label}</span>
            {description == null ? null : <span className="text-footnote text-muted-foreground">{description}</span>}
          </span>
          <Glyph
            glyph={ChevronDownGlyph}
            box={20}
            className="text-muted-foreground transition-transform duration-200 group-data-panel-open:rotate-180 motion-reduce:transition-none"
          />
        </BaseAccordion.Trigger>
      </BaseAccordion.Header>
      <BaseAccordion.Panel className="h-(--accordion-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <div className="pb-4 text-subheadline">{children}</div>
      </BaseAccordion.Panel>
    </BaseAccordion.Item>
  );
}

export const Accordion = Object.assign(AccordionRoot, { Item: AccordionItem });
