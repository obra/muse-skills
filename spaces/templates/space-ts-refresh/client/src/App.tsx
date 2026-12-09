// Muse web artifact scaffold. Replace this `App` with your real UI.
//
// What renders below is a plain working example, not a design. Replace its
// look before submit; keep the refresh wiring if the page shows outside data.
//
// The QueryClientProvider is already wired in `main.tsx` using the SDK's
// `spaceQueryClient`. Just import what you need from `@tanstack/react-query`
// and your typed `api` from `./api`. Don't construct your own `QueryClient`;
// the client validator rejects it.
//
// Typical pattern:
//
//   import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
//   import { api, type ApiResponse } from "./api";
//
//   type Item = ApiResponse<typeof api, "listItems">["items"][number];
//
//   export function App() {
//     const queryClient = useQueryClient();
//
//     const items = useQuery({
//       queryKey: ["items"],
//       queryFn: () => api.listItems({ limit: 50 }),
//     });
//
//     const addItem = useMutation({
//       mutationFn: (text: string) => api.addItem({ text }),
//       onSuccess: () => queryClient.invalidateQueries({ queryKey: ["items"] }),
//     });
//
//     if (items.isPending) return <p>Loading…</p>;
//     if (items.error) return <p>Failed: {String(items.error)}</p>;
//     return (
//       <ul>{items.data.items.map((i: Item) => <li key={i.id}>{i.text}</li>)}</ul>
//     );
//   }
//
// Query keys are tuples: include any args that affect the response
// (`["items", { limit, topic }]`) so cached results don't bleed across
// filters. Derive types from actions with `ApiRequest<typeof api, "name">`
// and `ApiResponse<typeof api, "name">` (re-exported from `./api`).
//
// `App` must be a NAMED export (`export function App`), not `export default`,
// because `main.tsx` imports it as `{ App }`.
//
// Name every control you render. The audit addresses an element by its
// accessible name, and a placeholder is not one — two number inputs both
// reporting "-" are indistinguishable to it and to a screen reader:
//
//   <input aria-label="Weight in kg" placeholder="—" />
//   <button aria-label="Add item">+</button>
//
// A visible label works too, as long as it is bound to the field:
// `<label htmlFor="weight">` next to `<input id="weight">`.
//
// `SafeAreaTopScrim` below keeps scrolled content readable under the top
// safe-area inset. Keep it, or replace it with a fixed or sticky header that
// uses `pt-safe`; do not use both.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshStatusLine, SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type Entries = ApiResponse<typeof api, "listEntries">;

export function App() {
  const queryClient = useQueryClient();
  const entries = useQuery({
    queryKey: ["entries"],
    queryFn: () => api.listEntries({ limit: 50 }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["entries"] });
  // Each `onError` keeps the SDK's generic failure notice off: the page says
  // what failed next to the kept data.
  const refresh = useMutation({
    mutationFn: () => api.refreshEntries({}),
    onError: () => {},
    onSettled: invalidate,
  });
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const add = useMutation({
    mutationFn: (value: string) => api.addEntry({ text: value }),
    onSuccess: ({ lookupError }, value) => {
      setText("");
      setNotice(lookupError ? `Added ${value}, but its details couldn't be fetched.` : `Added ${value}.`);
    },
    onError: (_error, value) => setNotice(`Couldn't add ${value}.`),
    onSettled: invalidate,
  });
  const data = entries.data;

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* Remove this if your real UI uses a fixed/sticky pt-safe top header. */}
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      <main className="px-4 pb-6 text-[var(--text)]">
        <h1 className="py-6 text-xl font-medium">__SPACE_TITLE__</h1>
        <button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
          Refresh
        </button>
        {/* In a non-English Space, pass `text` and `locale` in the Space's language. */}
        <RefreshStatusLine status={data?.status} mutation={refresh} className="text-sm text-[var(--dim)]" />
        <form onSubmit={(event) => { event.preventDefault(); if (text.trim()) add.mutate(text.trim()); }}>
          <input {...FIELDS.addEntry.text} aria-label="New entry" value={text} onChange={(event) => setText(event.target.value)} />
          <button type="submit" disabled={add.isPending || !text.trim()}>Add</button>
        </form>
        {notice && <p role="status" className="text-sm text-[var(--dim)]">{notice}</p>}
        <ul>
          {data?.entries.map((entry) => (
            <li key={entry.id}>
              {entry.text}: {[entry.details.join(", "), lookupNote(entry, data.status)].filter(Boolean).join(" · ")}
            </li>
          ))}
        </ul>
        {data?.entries.length === 0 && <p className="text-sm text-[var(--dim)]">No entries yet.</p>}
      </main>
    </div>
  );
}

// An entry's own lookup state, shown beside any kept details: never checked
// or failed is not "none".
function lookupNote(entry: Entries["entries"][number], status: Entries["status"]): string {
  const item = status.items[entry.key];
  if (item?.error) return `Couldn't refresh ${entry.text}.`;
  if (!item?.asOf) return "Not checked yet.";
  return entry.details.length ? "" : "No details.";
}
