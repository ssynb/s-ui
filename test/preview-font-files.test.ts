import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { installPreviewOps } from "../server/preview-ops.ts";
import { servePage } from "./page-fixture.ts";

test("a successful font stylesheet cannot hide a failed font file", async t => {
 const site = await servePage('<body>批量核查 198</body>');
 t.after(() => site.close());
 const browser = await chromium.launch();
 t.after(() => browser.close());
 const page = await browser.newPage();
 await page.route('**/broken-font.css', route => route.fulfill({ contentType: 'text/css', body: '@font-face { font-family: Broken; src: url("/broken.woff2"); }' }));
 await page.route('**/broken.woff2', route => route.abort());
 await page.goto(site.url);
 await page.evaluate(installPreviewOps, { allowed: [new URL(site.url).origin], type: 'font-test', tokenNames: [], styleLayer: 'style', inspect: undefined as never });
 for (let attempt = 0; attempt < 2; attempt++) {
  const reply = await page.evaluate(url => new Promise<{ok: boolean}>(resolve => {
   const listener = (event: MessageEvent) => {
    if (event.data.type !== 'font-test' || typeof event.data.ok !== 'boolean') return;
    window.removeEventListener('message', listener);
    resolve(event.data);
   };
   window.addEventListener('message', listener);
   window.postMessage({ type: 'font-test', id: 1, op: { name: 'loadFonts', urls: [url] } }, location.origin);
  }), `${site.url}broken-font.css`);
  assert.equal(reply.ok, false, 'font file failure must reach the caller, including retries');
 }
});
