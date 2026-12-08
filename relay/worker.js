// MTG Proxy Maker relay: a Cloudflare Worker that reads a public Moxfield deck for the app.
// Moxfield's API sends no CORS headers, so the browser can't read it from the app's page; this Worker
// fetches it from a server and answers the app with a trimmed copy.
//
//   GET /moxfield/<id>  ->  { name, format, publicUrl, boards: { commanders, companions, mainboard: [{ quantity, name, set, cn }] } }

const ALLOWED_ORIGINS = ['https://cmullis1.github.io', 'http://localhost:20969'];
const ID_PATTERN = /^[A-Za-z0-9_-]{5,40}$/;
const UPSTREAM = 'https://api2.moxfield.com/v3/decks/all/';
const USER_AGENT = 'mtg-proxy-relay (+https://cmullis1.github.io/MTG-Proxy-Maker/)';
const BOARDS = ['commanders', 'companions', 'mainboard'];
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 10000;
const CACHE_SECONDS = 300;
const CACHE_CONTROL = 'public, max-age=' + CACHE_SECONDS;
const CACHE_KEY_BASE = 'https://mtg-proxy-relay.invalid/moxfield/';

export function validId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

export function corsHeaders(origin) {
  const headers = { Vary: 'Origin' };
  if (typeof origin === 'string' && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Accept';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

// A board's cards as a list. An absent board is empty; a board or card the relay can't read throws, so a change
// in Moxfield's shape is reported as an upstream failure and never as a smaller deck.
function cardList(board) {
  if (board === undefined || board === null) return [];
  if (typeof board !== 'object' || Array.isArray(board)) throw new Error('board shape');
  const cards = board.cards;
  if (cards === undefined || cards === null) return [];
  if (typeof cards !== 'object') throw new Error('cards shape');
  const entries = Array.isArray(cards) ? cards : Object.values(cards);
  const out = [];
  for (const entry of entries) {
    const card = entry && typeof entry === 'object' ? entry.card : null;
    if (!card || typeof card !== 'object' || typeof card.name !== 'string' || !card.name) throw new Error('card shape');
    if (!Number.isInteger(entry.quantity) || entry.quantity < 1) throw new Error('quantity shape');
    out.push({
      quantity: entry.quantity,
      name: card.name,
      set: typeof card.set === 'string' ? card.set : '',
      cn: card.cn === undefined || card.cn === null ? '' : String(card.cn),
    });
  }
  return out;
}

// Keeps the three boards of a deck, in order, and only the fields the app reads.
export function trimDeck(upstream) {
  const boards = {};
  for (const key of BOARDS) boards[key] = cardList(upstream.boards[key]);
  return {
    name: typeof upstream.name === 'string' ? upstream.name : '',
    format: typeof upstream.format === 'string' ? upstream.format : '',
    publicUrl: typeof upstream.publicUrl === 'string' ? upstream.publicUrl : '',
    boards,
  };
}

function answer(status, body, origin, cacheable) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) };
  headers['Cache-Control'] = cacheable ? CACHE_CONTROL : 'no-store';
  return new Response(JSON.stringify(body), { status, headers });
}

function upstreamFailure(status) {
  return { status: 502, body: { error: 'upstream', status }, cacheable: false };
}

// Asks Moxfield for the deck. The deadline covers the headers and the body; past it the request is aborted and
// the answer is a 502, so a stalled upstream never holds the Worker.
async function fetchDeck(id, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => { controller.abort(); resolve(upstreamFailure(0)); }, timeoutMs);
  });
  const work = (async () => {
    let res;
    try {
      res = await fetch(UPSTREAM + id, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: controller.signal });
    } catch (e) {
      return upstreamFailure(0);
    }
    if (res.status === 404) return { status: 404, body: { error: 'missing' }, cacheable: true };
    if (res.status !== 200) return upstreamFailure(res.status);
    let data;
    try {
      data = await res.json();
    } catch (e) {
      return upstreamFailure(controller.signal.aborted ? 0 : 200);
    }
    if (!data || typeof data !== 'object' || !data.boards || typeof data.boards !== 'object' || Array.isArray(data.boards)) {
      return upstreamFailure(200);
    }
    try {
      return { status: 200, body: trimDeck(data), cacheable: true };
    } catch (e) {
      return upstreamFailure(200);
    }
  })();
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function getCache() {
  return typeof caches !== 'undefined' && caches && caches.default ? caches.default : null;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const url = new URL(request.url);
    const match = request.method === 'GET' ? /^\/moxfield\/([^/]+)$/.exec(url.pathname) : null;
    if (!match) return answer(404, { error: 'route' }, origin, false);
    const id = match[1];
    if (!validId(id)) return answer(400, { error: 'id' }, origin, false);

    const cache = getCache();
    const cacheKey = new Request(CACHE_KEY_BASE + id);
    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const stored = await hit.json();
        return answer(stored.status, stored.body, origin, true);
      }
    }

    const timeoutMs = env && Number.isFinite(env.UPSTREAM_TIMEOUT_MS) ? env.UPSTREAM_TIMEOUT_MS : DEFAULT_UPSTREAM_TIMEOUT_MS;
    const result = await fetchDeck(id, timeoutMs);
    if (result.cacheable && cache) {
      const stored = new Response(JSON.stringify({ status: result.status, body: result.body }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': CACHE_CONTROL },
      });
      const write = cache.put(cacheKey, stored);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(write);
      else await write;
    }
    return answer(result.status, result.body, origin, result.cacheable);
  },
};
