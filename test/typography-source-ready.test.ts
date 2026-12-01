import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { installPreviewOps } from '../server/preview-ops.ts';
import { inspectPage } from '../server/page-inspect.ts';
import { servePage } from './page-fixture.ts';

test('saved-font inspection waits for source styles, not the temporary preview layer', async t => {
 const site = await servePage('<style id="source">:root { --sui-font-sans: serif; }</style><p>Body text</p>'); t.after(()=>site.close());
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage();await page.goto(site.url);
 await page.evaluate(url=>new Promise<void>(resolve=>{const iframe=document.createElement('iframe');iframe.onload=()=>resolve();iframe.src=url;document.body.append(iframe)}),site.url);
 const frame=page.frames()[1]!;
 await frame.addScriptTag({content:`(${installPreviewOps.toString()})({allowed:[location.origin],type:'font-source',styleLayer:'style',tokenNames:['--sui-font-sans'],inspect:(${inspectPage.toString()})})`});
 await page.evaluate(()=>{
  let next=0; const pending=new Map();const target=document.querySelector('iframe')!.contentWindow!;
  window.addEventListener('message',e=>{if(e.source!==target||e.origin!==location.origin||e.data?.type!=='font-source'||typeof e.data.ok!=='boolean')return;pending.get(e.data.id)?.(e.data);pending.delete(e.data.id)});
  (window as any).request=(op:unknown)=>new Promise(resolve=>{const id=++next;pending.set(id,resolve);target.postMessage({type:'font-source',id,op},location.origin)});
 });
 await page.evaluate(()=>(window as any).request({name:'applyLayer',id:'polish-tokens',css:':root:root { --sui-font-sans: monospace; }'}));
 await page.evaluate(async()=>{
  (window as any).settled=false;
  (window as any).validation=(window as any).request({name:'inspect',savedFonts:{'--sui-font-sans':'monospace'}}).then((reply:unknown)=>{(window as any).settled=true;return reply});
  await (window as any).request({name:'ping'});
 });
 assert.equal(await page.evaluate(()=>(window as any).settled),false,'a successful save cannot be inferred from the preview layer');
 await frame.evaluate(()=>{document.querySelector('#source')!.textContent=':root { --sui-font-sans: monospace; }';});
 const reply=await page.evaluate(()=>(window as any).validation);
 assert.equal(reply.ok,true,'source style update releases the verification');
});
