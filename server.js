// Clubon server: serves the page and relays live room state between the big screen and phones.
// Rooms are named by their 5-letter code. Each connection keeps one "presence" object
// (host: game state; player: name, vehicle, last action). Everyone in a room gets everyone's presence,
// except that a player only ever receives their own hand of cards.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PAGE = path.join(__dirname, 'public', 'index.html');
const MAX_ROOM = 12, MAX_MSG = 16 * 1024;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (url === '/' || url === '/index.html') {
    fs.readFile(PAGE, (err, buf) => {
      if (err) { res.writeHead(500); return res.end('Page missing'); }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
      res.end(buf);
    });
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MSG });
const rooms = new Map(); // name -> Set<conn>
let nextId = 1;

// Hide other players' cards: replace each hand that isn't the viewer's with blanks of the same length.
function viewFor(pres, viewer) {
  const st = pres && pres.st;
  if (pres.role !== 'host' || !st || !st.t || !st.t.hands) return pres;
  const mine = viewer.presence.role === 'host' && viewer.isHostOf ? null : viewer.presence.pid;
  if (mine === null) return pres; // the big screen itself
  const hands = {};
  for (const [id, h] of Object.entries(st.t.hands)) hands[id] = id === mine ? h : h.map(() => '??');
  return { ...pres, st: { ...st, t: { ...st.t, hands } } };
}

function broadcast(room) {
  const set = rooms.get(room); if (!set) return;
  for (const to of set) {
    const peers = [...set].map(c => ({ peer: c.id, presence: c === to ? c.presence : viewFor(c.presence, to) }));
    if (to.readyState === 1) to.send(JSON.stringify({ t: 'peers', me: to.id, peers }));
  }
}

function leave(c) {
  if (!c.room) return;
  const set = rooms.get(c.room);
  if (set) { set.delete(c); if (!set.size) rooms.delete(c.room); else broadcast(c.room); }
  c.room = null;
}

wss.on('connection', c => {
  c.id = 'p' + (nextId++).toString(36) + Math.random().toString(36).slice(2, 6);
  c.presence = {}; c.room = null; c.alive = true;
  c.on('pong', () => { c.alive = true; });
  c.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') return c.send('{"t":"pong"}');
    if (m.t === 'join') {
      const name = String(m.room || '').toLowerCase();
      if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) return c.send('{"t":"error","code":"invalid_argument"}');
      leave(c);
      const set = rooms.get(name) || new Set();
      if (set.size >= MAX_ROOM) return c.send('{"t":"error","code":"room_full"}');
      set.add(c); rooms.set(name, set); c.room = name; c.presence = {};
      c.send(JSON.stringify({ t: 'joined', room: name, me: c.id }));
      return broadcast(name);
    }
    if (m.t === 'pres' && c.room && m.p && typeof m.p === 'object') {
      for (const [k, v] of Object.entries(m.p)) { if (v === null) delete c.presence[k]; else c.presence[k] = v; }
      // Only the first connection to claim "host" in a room is treated as the big screen.
      if (c.presence.role === 'host') {
        const set = rooms.get(c.room);
        const other = [...set].find(x => x !== c && x.isHostOf === c.room);
        if (other) delete c.presence.role; else c.isHostOf = c.room;
      }
      return broadcast(c.room);
    }
    if (m.t === 'leave') { leave(c); }
  });
  c.on('close', () => leave(c));
});

// Drop dead connections every 30 seconds.
setInterval(() => {
  for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); }
}, 30000);

server.listen(PORT, () => console.log('Clubon running on port ' + PORT));
