// The widget: a separate, glanceable view of this artifact. `main.tsx`
// renders it instead of `App` when the host opens the page with
// `#hatch_view=widget`, inside the same frame (QueryClient, root wrapper), so
// read data through the same hooks and `api` calls `App` uses rather than
// duplicating them.
//
// Build it from the kit in ./widget-kit (read ./widget-kit/index.ts first): one
// <WidgetFrame> holding the one layout that fits what this widget says: a
// value (Glance), a number toward a goal (Progress), a few rows (List), a
// state (Status), a question or offer (Prompt), or pictures (Gallery),
// wrapped in PhotoWithDetail when there is a photo of the thing. The layout
// picks what to show at each size, so pass the content and let it decide.
// Replace the placeholder below.
//
// One artifact can offer several widgets, declared in space.json
// (`"widgets": [{"id": "today", "name": "Today", "refreshMinutes": 15}]`);
// `widgetId` says which one to draw, and `widgetInstance` which placement of
// it, so the same widget can show different content in each place.

import { widgetId } from "./spaceTarget";
import { Glance, WidgetFrame } from "./widget-kit";

export function Widget() {
  return (
    <WidgetFrame>
      <div data-widget={widgetId ?? "default"} style={{ display: "contents" }}>
        <Glance label="Setting up" value="–" caption="Nothing to show yet" />
      </div>
    </WidgetFrame>
  );
}
