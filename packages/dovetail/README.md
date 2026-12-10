# @till-ts/dovetail

Live updates for Till through Dovetail: the watcher of `till watch`, the publishers (Dovetail server, Rails, Supabase, Neon) and the publish handler. It sends public values and notices only, never secrets.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/dovetail
```

## Use

```ts
import { tillPublishHandler } from '@till-ts/dovetail'

// On the Dovetail server: the route POST /till/publish takes the documents that `till watch`
// sends, and gives each one to the room it names. The handler is (Request) => Promise<Response>.
const handle = tillPublishHandler({
  token: process.env.TILL_PUBLISH_TOKEN!,
  broadcast: (room, document) => dovetail.publish(room, document),
})
```

The guide: <https://ember-workbench.dev/till/guide/live-updates.html>

## License

MIT
