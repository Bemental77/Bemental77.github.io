// scry_bridge.js - page side of the Wagic card-art hook (Track G). Load it BEFORE /mtg/wagic.js (after mtg/net.js).
// The engine (gen/WCachedResource.cpp) calls WagicScry.request(set, mtgid, name) when sets/<SET>/<id>.jpg is missing.
// We fetch the picture through WagicNet.cardImage(name) (Scryfall, >=100 ms spacing, cached per name, no custom headers),
// shrink it to Wagic's own card size (200x285) + thumbnail (45x64), FS.writeFile() both where the engine looks, then tell the
// engine (Module._wagic_card_art_ready) so its cached "no such file" is dropped. Nothing here blocks the engine's thread.
(function () {
  'use strict';
  var seen = {};            // "SET/id" -> true once requested (a failure is retried only after RETRY_MS)
  var queue = [];           // newest request first: cards on screen now matter more than ones scrolled past
  var active = 0, MAX_ACTIVE = 3, RETRY_MS = 30000;
  var stats = { requested: 0, written: 0, failed: 0, lastError: '' };
  function nowMs() { return (window.performance && performance.now) ? performance.now() : 0; }
  function drawJpeg(bitmap, w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, 0, 0, w, h);
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('toBlob')); }, 'image/jpeg', 0.88); });
  }
  function bytes(blob) { return blob.arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
  function mkdirs(dir) { try { Module.FS.mkdirTree(dir); } catch (e) { /* exists */ } }
  async function fetchOne(job) {
    var url = await window.WagicNet.cardImage(job.name);            // blob: URL of Scryfall's 'normal' image
    var blob = await (await fetch(url)).blob();
    var bmp = await createImageBitmap(blob);
    var full = await bytes(await drawJpeg(bmp, 200, 285));
    var thumb = await bytes(await drawJpeg(bmp, 45, 64));
    if (bmp.close) bmp.close();
    var base = '/Res/sets/' + job.set;
    mkdirs(base + '/thumbnails');
    Module.FS.writeFile(base + '/' + job.id + '.jpg', full);
    Module.FS.writeFile(base + '/thumbnails/' + job.id + '.jpg', thumb);
    Module._wagic_card_art_ready(job.id);
    stats.written++;
  }
  function pump() {
    while (active < MAX_ACTIVE && queue.length) {
      var job = queue.shift(); active++;
      fetchOne(job).catch(function (e) {
        stats.failed++; stats.lastError = String(e && e.message || e);
        setTimeout(function () { delete seen[job.set + '/' + job.id]; }, RETRY_MS);
      }).then(function () { active--; pump(); });
    }
  }
  window.WagicScry = {
    stats: stats,
    request: function (set, id, name) {
      var k = set + '/' + id; if (seen[k] || !name) return;
      if (!window.WagicNet || !window.WagicNet.cardImage || !window.Module || !Module._wagic_card_art_ready) return;
      seen[k] = true; stats.requested++; queue.unshift({ set: set, id: id, name: name }); pump();
    },
  };
})();
