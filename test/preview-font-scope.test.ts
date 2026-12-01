import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { installPreviewOps } from "../server/preview-ops.ts";
import { servePage } from "./page-fixture.ts";

test("valid requested fonts ignore unrelated broken faces, including repeated loads and refresh", async t => {
 const site = await servePage('<style>@font-face { font-family: Unused; src: url("/unused.woff2"); }</style><body>Font sample</body>');
 t.after(() => site.close());
 const browser = await chromium.launch();
 t.after(() => browser.close());
 const page = await browser.newPage();
 let unrelatedRequests = 0;
 await page.route('**/unused.woff2', route => { unrelatedRequests++; return route.abort(); });
 await page.route('https://fonts.test/valid.css', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/css', body: '@font-face { font-family: Valid; src: local("Arial"), local("Liberation Sans"); }' }));
 await page.goto(site.url);
 await page.evaluate(url => new Promise<void>(resolve => {
  const iframe = document.createElement('iframe');
  iframe.addEventListener('load', () => resolve(), { once: true });
  iframe.src = url;
  document.body.append(iframe);
 }), site.url);
 const frame = page.frames().find(frame => frame !== page.mainFrame())!;
 for (let visit = 0; visit < 2; visit++) {
  if (visit) await frame.goto(site.url);
  await frame.evaluate(installPreviewOps, { allowed: [new URL(site.url).origin], type: 'font-test', tokenNames: [], styleLayer: 'style', inspect: undefined as never });
  for (let attempt = 0; attempt < 2; attempt++) {
   const reply = await page.evaluate(id => new Promise<{ok: boolean}>(resolve => {
    const preview = document.querySelector('iframe')!.contentWindow!;
    const listener = (event: MessageEvent) => {
     if (event.source !== preview || event.origin !== location.origin || event.data.type !== 'font-test' || event.data.id !== id || typeof event.data.ok !== 'boolean') return;
     window.removeEventListener('message', listener);
     resolve(event.data);
    };
    window.addEventListener('message', listener);
    preview.postMessage({ type: 'font-test', id, op: { name: 'loadFonts', urls: ['https://fonts.test/valid.css'] } }, location.origin);
   }), visit * 2 + attempt + 1);
   assert.equal(reply.ok, true, 'only the requested font may block preview or saving');
   assert.equal(await frame.evaluate(() => document.fonts.check('16px Valid', 'Font sample')), true);
   assert.equal(unrelatedRequests, 0, 'unused project fonts must not be fetched');
  }
 }
});
