/* 인터넷 없이 보기: 암호화된 사이트 파일 3개만 이 기기에 저장해 둔다 (일정 내용 없음) */
var CACHE = 'trip-offline-v1';
var BASE = self.registration.scope;
var WAIT = 3000; // 일정 파일: 이 시간 안에 응답이 없으면 저장본을 보여준다

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf('trip-offline') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function kind(href) {
  if (href.indexOf(BASE) !== 0) return null;
  var p = href.slice(BASE.length).split(/[?#]/)[0];
  if (p === '' || p === 'index.html') return 'page';
  if (p === 'data/trip.enc') return 'trip';
  if (p === 'data/media.enc') return 'media';
  return null;
}
function marked(r) {
  var h = new Headers(r.headers); h.set('X-From-Cache', '1');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

// 인터넷 먼저, 늦거나 안 되면 저장본
function netFirst(req, key) {
  return caches.open(CACHE).then(function (c) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var fromCache = function () { return c.match(key).then(function (r) { return r ? marked(r) : null; }); };
      var timer = setTimeout(function () { fromCache().then(function (r) { if (r && !done) { done = true; resolve(r); } }); }, WAIT);
      fetch(req).then(function (r) {
        clearTimeout(timer);
        if (r.ok) c.put(key, r.clone());
        if (!done) { done = true; resolve(r); }
      }).catch(function () {
        clearTimeout(timer);
        fromCache().then(function (r) { if (!done) { done = true; if (r) resolve(r); else reject(new Error('offline')); } });
      });
    });
  });
}

// 사진: 저장본 먼저. 새 버전일 때만 받고, 예전 버전은 지운다
function mediaFirst(req) {
  return caches.open(CACHE).then(function (c) {
    return c.match(req.url).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (r.ok) {
          var copy = r.clone();
          c.keys().then(function (ks) { ks.forEach(function (k) { if (kind(k.url) === 'media' && k.url !== req.url) c.delete(k); }); });
          c.put(req.url, copy);
        }
        return r;
      }).catch(function () {
        return c.keys().then(function (ks) {
          for (var i = 0; i < ks.length; i++) if (kind(ks[i].url) === 'media') return c.match(ks[i]);
          throw new Error('offline');
        });
      });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var k = kind(req.url);
  if (k === 'page') e.respondWith(netFirst(req, BASE + 'index.html'));
  else if (k === 'trip') e.respondWith(netFirst(req, BASE + 'data/trip.enc'));
  else if (k === 'media') e.respondWith(mediaFirst(req));
});
