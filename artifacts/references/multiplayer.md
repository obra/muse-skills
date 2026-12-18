---
description: A web artifact several people use at once, like a shared board, a game, or a poll. Who is here, who did what, and keeping everyone's page current.
---

# Multiplayer spaces

The user can share a space with their Muse connections. Everyone opens it through the user's Muse with their assigned role.

## Who is here

In the page, `useSpaceViewer()` from `@hatch/space-sdk/client` returns `{ you, host, present }` or null.

- Each person has `id`, `name` (can be null), `role` (`view`, `use`, or `edit`), and `owner`.
- `you` is the viewer. `present` is everyone here, including `you`. Match people by `id`.
- `host` is the owner, present or away.
- Null means no one else can be here, like on a public share link. Hide the who's-here parts.

Outside React, `subscribeSpaceViewer(listener)` gives the same value, plus `join`, `leave`, and `change` events.

## Keeping pages current

Every action that changes data must call `ctx.invalidateQueries()`. Other people's pages then refetch, as long as they use `useSpaceViewer()`. Don't poll for other people's changes.

A connection's page can make 120 requests a minute and 2,400 an hour to the user's Muse; past that they fail. In a live game, send a player's moves only when they change, batched, not on every frame or keypress.

## Who did what

In an action, get the person from `ctx.viewer`. Don't trust one passed in the action's arguments.

- `source` is `"peer"` for someone the user shared with. Store their `museId` and `name`.
- `isOwner` true means the action is attributed to the owner, including when their Muse or a schedule acts on their behalf. Show them with `host` in the page.
- If the Space tracks who performed an owner-attributed action, use the local viewer's `delegate` to distinguish a Muse or schedule from a direct owner action.
- For anyone else, like a share link visitor or no `ctx.viewer`, don't name anyone.

In the page, match a stored `museId` to a person's `id`. Keep records shared where the feature calls for shared data. Enforce role and per-person restrictions in server actions using `ctx.viewer`. A peer's `role` grants staff or organizer access only if the request or workflow says so. Hide mutation controls for `view` peers. Their database and blob writes are blocked, but actions still run. Keep writes out of actions that run on open or refetch.

```ts
addCard: defineAction({
  request: z.object({ text: z.string().min(1).max(500) }),
  response: z.object({ ok: z.literal(true) }),
  async handler(ctx, { text }) {
    const viewer = ctx.viewer;
    const by =
      viewer?.source === "peer"
        ? { byMuse: viewer.museId, byName: viewer.name ?? null }
        : { byMuse: null, byName: null };
    const byOwner = viewer?.isOwner === true;
    await ctx.db<typeof schema>().insert(schema.cards).values({ text, byOwner, ...by });
    ctx.invalidateQueries();
    return { ok: true };
  },
}),
```
