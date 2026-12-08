# MTG Proxy Maker relay

A small Cloudflare Worker that lets the app import a public Moxfield deck. Moxfield doesn't allow other websites to read its decks, so the app asks this Worker, and the Worker asks Moxfield.

It has one route, `GET /moxfield/<id>`, where `<id>` is the part of a deck link after `/decks/`. It answers with the deck's commander, companion and main boards (name, quantity, set and collector number of each card), and nothing else. Browsers on `https://cmullis1.github.io` and `http://localhost:20969` are allowed to read its answers (cross-origin access is enabled for those two origins only); the endpoint is otherwise public, and any other client can call it. It caches each answer for 5 minutes, and gives up on Moxfield after 10 seconds with a 502.

Moxfield's API isn't a published, supported one, so it can change without notice. If the import stops working, the app tells you and offers the copy-and-paste route instead.

## Deploy (once, free plan)

You need a Cloudflare account. From this folder:

```
npx wrangler login
npx wrangler deploy
```

`wrangler deploy` prints the Worker's address, like `https://mtg-proxy-relay.<your-name>.workers.dev`. Put that address, without a trailing slash, into the `MOXFIELD_RELAY` constant in the app's script in `MTG Proxy Maker.html` (search for `MOXFIELD_RELAY`).

Then try it with a public deck: `https://<your-address>/moxfield/<deck id>` should answer with JSON.

## Tests

```
node --test relay/
```

They use Node's built-in runner and need no packages.
