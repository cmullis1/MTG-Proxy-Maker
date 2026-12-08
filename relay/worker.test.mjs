// Run with: node --test relay/
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { validId, corsHeaders, trimDeck, DEFAULT_UPSTREAM_TIMEOUT_MS } from './worker.js';

const APP = 'https://cmullis1.github.io';
const DEV = 'http://localhost:20969';
const realFetch = globalThis.fetch;
const realCaches = globalThis.caches;

let calls;
function stubFetch(handler) {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init: init || {} });
    return handler(String(url), init || {});
  };
}
function fakeCaches() {
  const store = new Map();
  const cache = {
    async match(req) {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) { store.set(req.url, res.clone()); },
  };
  globalThis.caches = { default: cache };
  return store;
}
function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
}
function get(path, origin) {
  return new Request('https://relay.example' + path, { headers: origin ? { Origin: origin } : {} });
}

// A body shaped like Moxfield's v3 deck answer.
function upstreamDeck() {
  return {
    name: 'Atraxa Superfriends',
    format: 'commander',
    publicUrl: 'https://moxfield.com/decks/abcde12345',
    id: 'abcde12345',
    boards: {
      mainboard: { count: 3, cards: {
        a1: { quantity: 1, boardType: 'mainboard', card: { name: 'Sol Ring', set: 'c21', cn: '263', id: 'x' } },
        a2: { quantity: 10, boardType: 'mainboard', card: { name: 'Forest', set: 'c21', cn: '280' } },
      } },
      sideboard: { count: 1, cards: { s1: { quantity: 1, card: { name: 'Side Card', set: 'abc', cn: '1' } } } },
      maybeboard: { count: 1, cards: { m1: { quantity: 1, card: { name: 'Maybe Card', set: 'abc', cn: '2' } } } },
      commanders: { count: 1, cards: { c1: { quantity: 1, card: { name: 'Atraxa, Praetors\' Voice', set: 'c16', cn: '28' } } } },
      companions: { count: 1, cards: { k1: { quantity: 1, card: { name: 'Lurrus of the Dream-Den', set: 'iko', cn: '226' } } } },
      attractions: { count: 0, cards: {} },
    },
  };
}

beforeEach(() => { fakeCaches(); });
afterEach(() => { globalThis.fetch = realFetch; globalThis.caches = realCaches; });

test('validId accepts 5 to 40 of A-Z a-z 0-9 _ -', () => {
  for (const id of ['abcde', 'a'.repeat(40), 'Ab_-9xYz1', 'q1W2e3R4t5']) assert.equal(validId(id), true, id);
  for (const id of ['abcd', 'a'.repeat(41), 'ab cd', 'ab/cd', 'ab.cd', 'ab%20cd', '', 'abcéd', undefined, null, 12345]) {
    assert.equal(validId(id), false, String(id));
  }
});

test('corsHeaders allows the two origins and no other', () => {
  assert.equal(corsHeaders(APP)['Access-Control-Allow-Origin'], APP);
  assert.equal(corsHeaders(DEV)['Access-Control-Allow-Origin'], DEV);
  for (const o of ['https://evil.example', 'http://localhost:3000', 'https://cmullis1.github.io.evil.example', '', null, undefined]) {
    assert.equal(corsHeaders(o)['Access-Control-Allow-Origin'], undefined, String(o));
  }
});

test('trimDeck keeps exactly the three boards in order and maps the card fields', () => {
  const t = trimDeck(upstreamDeck());
  assert.deepEqual(Object.keys(t), ['name', 'format', 'publicUrl', 'boards']);
  assert.deepEqual(Object.keys(t.boards), ['commanders', 'companions', 'mainboard']);
  assert.deepEqual(t.boards.commanders, [{ quantity: 1, name: "Atraxa, Praetors' Voice", set: 'c16', cn: '28' }]);
  assert.deepEqual(t.boards.companions, [{ quantity: 1, name: 'Lurrus of the Dream-Den', set: 'iko', cn: '226' }]);
  assert.deepEqual(t.boards.mainboard, [
    { quantity: 1, name: 'Sol Ring', set: 'c21', cn: '263' },
    { quantity: 10, name: 'Forest', set: 'c21', cn: '280' },
  ]);
  assert.equal(t.name, 'Atraxa Superfriends');
  assert.equal(t.format, 'commander');
  assert.equal(t.publicUrl, 'https://moxfield.com/decks/abcde12345');
});

test('trimDeck gives an empty array for a missing board and accepts an array of cards', () => {
  const t = trimDeck({ name: 'N', boards: { mainboard: { cards: [{ quantity: 2, card: { name: 'Opt', set: 'dom', cn: '60' } }] } } });
  assert.deepEqual(t.boards.commanders, []);
  assert.deepEqual(t.boards.companions, []);
  assert.deepEqual(t.boards.mainboard, [{ quantity: 2, name: 'Opt', set: 'dom', cn: '60' }]);
  assert.equal(t.format, '');
  assert.equal(t.publicUrl, '');
});

test('OPTIONS from an allowed origin answers 204 with CORS headers', async () => {
  stubFetch(() => { throw new Error('no upstream for a preflight'); });
  for (const o of [APP, DEV]) {
    const res = await worker.fetch(new Request('https://relay.example/moxfield/abcde12345', { method: 'OPTIONS', headers: { Origin: o } }));
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), o);
    assert.match(res.headers.get('Access-Control-Allow-Methods'), /GET/);
  }
  assert.equal(calls.length, 0);
});

test('OPTIONS from a foreign origin carries no allow-origin header', async () => {
  const res = await worker.fetch(new Request('https://relay.example/moxfield/abcde12345', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }));
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

test('a good deck answers 200 with the trimmed JSON, CORS and a 5 minute cache header', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), APP);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=300');
  assert.match(res.headers.get('Content-Type'), /application\/json/);
  const body = await res.json();
  assert.deepEqual(Object.keys(body.boards), ['commanders', 'companions', 'mainboard']);
  assert.equal(body.boards.mainboard.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api2.moxfield.com/v3/decks/all/abcde12345');
});

test('the upstream request sends the User-Agent and Accept headers', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  await worker.fetch(get('/moxfield/abcde12345', APP));
  const h = new Headers(calls[0].init.headers);
  assert.equal(h.get('User-Agent'), 'mtg-proxy-relay (+https://cmullis1.github.io/MTG-Proxy-Maker/)');
  assert.equal(h.get('Accept'), 'application/json');
});

test('a foreign origin gets the answer but no allow-origin header', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  const res = await worker.fetch(get('/moxfield/abcde12345', 'https://evil.example'));
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
});

test('other paths give 404 route and bad ids give 400 id, without calling upstream', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  for (const p of ['/', '/moxfield', '/moxfield/', '/other/abcde12345', '/moxfield/abcde12345/extra']) {
    const res = await worker.fetch(get(p, APP));
    assert.equal(res.status, 404, p);
    assert.deepEqual(await res.json(), { error: 'route' }, p);
  }
  for (const p of ['/moxfield/abcd', '/moxfield/' + 'a'.repeat(41), '/moxfield/ab.cd', '/moxfield/ab%20cd']) {
    const res = await worker.fetch(get(p, APP));
    assert.equal(res.status, 400, p);
    assert.deepEqual(await res.json(), { error: 'id' }, p);
  }
  assert.equal(calls.length, 0);
});

test('only GET is served', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  const res = await worker.fetch(new Request('https://relay.example/moxfield/abcde12345', { method: 'POST', headers: { Origin: APP } }));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'route' });
  assert.equal(calls.length, 0);
});

test('upstream 404 passes through as 404 missing, cached for 5 minutes', async () => {
  stubFetch(() => new Response('not found', { status: 404 }));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'missing' });
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=300');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), APP);
});

test('upstream 500 gives 502 with the upstream status, and is not cached', async () => {
  stubFetch(() => new Response('boom', { status: 500 }));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream', status: 500 });
  assert.notEqual(res.headers.get('Cache-Control'), 'public, max-age=300');
});

test('a fetch that throws gives 502', async () => {
  stubFetch(() => { throw new TypeError('network down'); });
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error, 'upstream');
});

test('a non-JSON body gives 502', async () => {
  stubFetch(() => new Response('<html>challenge</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream', status: 200 });
});

test('a JSON body without a boards object gives 502', async () => {
  for (const bad of [{ name: 'X' }, { name: 'X', boards: null }, { name: 'X', boards: 'nope' }, [], 'str', null]) {
    stubFetch(() => jsonRes(bad));
    const res = await worker.fetch(get('/moxfield/abcde12345', APP));
    assert.equal(res.status, 502, JSON.stringify(bad));
    assert.deepEqual(await res.json(), { error: 'upstream', status: 200 });
  }
});

test('a board that is present but not a list of cards gives 502, an absent board still gives []', async () => {
  const bads = [
    { mainboard: { cards: 'new-format' } },
    { mainboard: { cards: 7 } },
    { mainboard: 'nope' },
    { commanders: { cards: true }, mainboard: { cards: {} } },
  ];
  for (const boards of bads) {
    stubFetch(() => jsonRes({ name: 'X', boards }));
    const res = await worker.fetch(get('/moxfield/abcde12345', APP));
    assert.equal(res.status, 502, JSON.stringify(boards));
    assert.deepEqual(await res.json(), { error: 'upstream', status: 200 });
    assert.notEqual(res.headers.get('Cache-Control'), 'public, max-age=300');
  }
  stubFetch(() => jsonRes({ name: 'X', boards: { mainboard: { cards: { a: { quantity: 1, card: { name: 'Opt', set: 'dom', cn: '60' } } } } } }));
  const ok = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(body.boards.commanders, []);
  assert.deepEqual(body.boards.companions, []);
});

test('a card entry without a string name and a positive whole quantity gives 502, even beside good cards', async () => {
  const good = { quantity: 1, card: { name: 'Sol Ring', set: 'c21', cn: '263' } };
  const bads = [
    { quantity: 1, card: {} },
    { quantity: 1, card: { name: '' } },
    { quantity: 1, card: { name: 5 } },
    { quantity: 1 },
    { quantity: 0, card: { name: 'Opt' } },
    { quantity: -2, card: { name: 'Opt' } },
    { quantity: 1.5, card: { name: 'Opt' } },
    { quantity: '2', card: { name: 'Opt' } },
    { card: { name: 'Opt' } },
    null,
    'junk',
  ];
  for (const bad of bads) {
    stubFetch(() => jsonRes({ name: 'X', boards: { mainboard: { cards: { g: good, b: bad } } } }));
    const res = await worker.fetch(get('/moxfield/abcde12345', APP));
    assert.equal(res.status, 502, JSON.stringify(bad));
    assert.deepEqual(await res.json(), { error: 'upstream', status: 200 });
  }
});

test('trimDeck refuses an unsupported shape by throwing', () => {
  assert.throws(() => trimDeck({ boards: { mainboard: { cards: 'x' } } }));
  assert.throws(() => trimDeck({ boards: { mainboard: { cards: [{ quantity: 1, card: {} }] } } }));
});

test('an upstream that never answers gives 502 after the deadline, and the Worker still answers', async () => {
  stubFetch(() => new Promise(() => {}));
  const started = Date.now();
  const res = await worker.fetch(get('/moxfield/abcde12345', APP), { UPSTREAM_TIMEOUT_MS: 40 });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream', status: 0 });
  assert.ok(Date.now() - started < 2000);
  assert.notEqual(res.headers.get('Cache-Control'), 'public, max-age=300');
});

test('a body that never finishes gives 502 after the deadline too, and the request is aborted', async () => {
  let signal;
  stubFetch((url, init) => {
    signal = init.signal;
    return { status: 200, json: () => new Promise(() => {}) };
  });
  const res = await worker.fetch(get('/moxfield/abcde12345', APP), { UPSTREAM_TIMEOUT_MS: 40 });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream', status: 0 });
  assert.ok(signal && signal.aborted, 'the upstream request was aborted');
});

test('the upstream fetch carries an abort signal and the default deadline is 10 seconds', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 200);
  assert.ok(calls[0].init.signal && typeof calls[0].init.signal.aborted === 'boolean');
  assert.equal(DEFAULT_UPSTREAM_TIMEOUT_MS, 10000);
});

test('a second request inside the window is answered from the cache', async () => {
  stubFetch(() => jsonRes(upstreamDeck()));
  const a = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(a.status, 200);
  const b = await worker.fetch(get('/moxfield/abcde12345', DEV));
  assert.equal(b.status, 200);
  assert.equal(b.headers.get('Access-Control-Allow-Origin'), DEV);
  assert.equal(calls.length, 1);
  assert.equal((await b.json()).boards.mainboard.length, 2);
  await worker.fetch(get('/moxfield/zzzzz99999', APP));
  assert.equal(calls.length, 2);
});

test('the worker still answers when the Cache API is missing', async () => {
  globalThis.caches = undefined;
  stubFetch(() => jsonRes(upstreamDeck()));
  const res = await worker.fetch(get('/moxfield/abcde12345', APP));
  assert.equal(res.status, 200);
});
