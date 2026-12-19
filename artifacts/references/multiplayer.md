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

In an action, get who acted from `ctx.viewer`. Don't trust a person passed in the action's arguments.

- `source: "peer"`: a connection the user shared this Space with on the Muse Network, using it from their own Muse. Store their `museId` and `name`.
- `isOwner: true`: the action is attributed to the owner, on their Muse or a share link, including when their Muse or a schedule acts for them. Show them with `host` in the page. If the Space tracks who performed an owner-attributed action, use the local viewer's `delegate` to tell a Muse or schedule from a direct owner action.
- `delegate` with `isOwner: false`: the user's Muse worked in a connection's conversation, not as the user's own action.
  - With `onBehalfOf`, it worked for that connection: a task they started from this Space, something they asked for in their conversation with the user's Muse, or a schedule set up there. Store `onBehalfOf.museId` and `onBehalfOf.name`, as for a peer.
  - Without it, it worked for a whole group, even if one member started it, or the user asked for it in that conversation. Don't name a person.
- Anyone else: don't name anyone. That includes a share link visitor, and no `ctx.viewer`, which is how a task this Space starts from the user's own page arrives.

For a rule, check one field:

- Only the owner may do it: `isOwner`. It's false when the Muse works for a connection.
- Who it was for: the peer viewer, or `onBehalfOf`.

In the page, match a stored `museId` to a person's `id`. Keep records shared where the feature calls for shared data. Enforce role and per-person restrictions in server actions using `ctx.viewer`. A peer's `role` grants staff or organizer access only if the request or workflow says so. Hide mutation controls for `view` peers. Their database and blob writes are blocked, but actions still run. Keep writes out of actions that run on open or refetch.

```ts
addCard: defineAction({
  request: z.object({ text: z.string().min(1).max(500) }),
  response: z.object({ ok: z.literal(true) }),
  async handler(ctx, { text }) {
    const viewer = ctx.viewer;
    const person =
      viewer?.source === "peer"
        ? viewer
        : viewer?.source === "local"
          ? viewer.onBehalfOf
          : undefined;
    const byOwner = viewer?.isOwner === true;
    await ctx.db<typeof schema>().insert(schema.cards).values({
      text,
      byOwner,
      byMuse: person?.museId ?? null,
      byName: person?.name ?? null,
    });
    ctx.invalidateQueries();
    return { ok: true };
  },
}),
```
