/* global process */

// waitForPageEvent must catch the event no matter how soon the page fires it,
// and must fail with a clear error, not hang, when the page never fires it.

var test = require('tape');
var http = require('http');
var Webimage = require('../index');

function pageThatFires(when) {
  const fire = 'document.dispatchEvent(new CustomEvent("renderDone"))';
  const scripts = {
    duringParse: fire,
    onLoad: `addEventListener("load", () => { ${fire} })`,
    afterLoad100: `addEventListener("load", () => setTimeout(() => { ${fire} }, 100))`,
    never: ''
  };
  return `<!DOCTYPE html><html><body>page<script>${scripts[when]}</script></body></html>`;
}

var server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(pageThatFires(req.url.slice(1)));
});

server.listen(0, '127.0.0.1', () => Webimage(useWebimage));

function useWebimage(error, webimage) {
  if (error) {
    throw error;
  }
  const base = `http://127.0.0.1:${server.address().port}/`;

  ['duringParse', 'onLoad', 'afterLoad100'].forEach(when => {
    test(`url: catches an event fired ${when}, without waiting out waitLimit`, t =>
      shoot(t, { url: base + when }, { ok: true, underMS: 1500 })
    );
    test(`html: catches an event fired ${when}`, t =>
      shoot(t, { html: pageThatFires(when) }, { ok: true, underMS: 1500 })
    );
  });

  test('url: fails with a clear error when the event never fires', t =>
    shoot(t, { url: base + 'never', pageEventTimeout: 1000 }, { ok: false, underMS: 2500 })
  );
  test('html: fails with a clear error when the event never fires', t =>
    shoot(t, { html: pageThatFires('never'), pageEventTimeout: 1000 }, { ok: false, underMS: 2500 })
  );

  test('Shut down', t => {
    webimage.shutDown(error => {
      t.error(error, 'No error while shutting down.');
      server.close();
      t.end();
    });
  });

  function shoot(t, opts, { ok, underMS }) {
    const start = process.hrtime();
    webimage.getImage(
      { waitForPageEvent: 'renderDone', viewportOpts: { width: 200, height: 100 }, ...opts },
      (error, buffer) => {
        const [s, ns] = process.hrtime(start);
        const elapsedMS = s * 1000 + ns / 1e6;
        if (ok) {
          t.error(error, 'No error.');
          t.ok(buffer && buffer.length > 0, 'Got an image.');
        } else {
          t.ok(error && /did not fire within 1000 ms/.test(error.message), `Clear error: ${error && error.message}`);
        }
        t.ok(elapsedMS < underMS, `Took ${Math.round(elapsedMS)} ms (limit ${underMS} ms).`);
        t.end();
      }
    );
  }
}
