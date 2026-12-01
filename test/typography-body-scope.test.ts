import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { DESIGN_TOKENS, TOKENS_FILE } from '../server/design-tokens.ts';
import { readTokensStatus, saveTokens } from '../server/tokens-file.ts';
import { tokenDraft, EMPTY_DRAFT } from '../web/src/polish/state.ts';
import { tokenLayer } from '../web/src/polish/draft.ts';

test('font roles skip mixed blocks and preserve inherited fonts through repeated saves', async t => {
 const dir = await mkdtemp(join(tmpdir(),'font-body-scope-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,'src'));
 await writeFile(join(dir,TOKENS_FILE), ':root {\n'+DESIGN_TOKENS.filter(x=>!['--sui-font-page','--sui-font-ui'].includes(x.name)).map(x=>`${x.name}: monospace;`).join('\n')+'\n}');
 const browser = await chromium.launch();t.after(()=>browser.close());
 const page = await browser.newPage();
 const html = '<style>body{font-family:var(--sui-font-sans)}p,td span{font-family:serif}h1{font-family:monospace}button,code{font-family:inherit}</style><nav><ul><li><a href="#">Navigation</a></li></ul></nav><h1>Heading</h1><h2>Mixed heading <button>Action</button></h2><p id="plain">Paragraph</p><p id="mixed">Mixed <button>Control</button><code>Code</code></p><table><tr><td><span>Table</span></td></tr></table>';
 const observe = ()=>page.evaluate(()=>['nav a','#mixed','h2','h2 button','#mixed button','code','#plain','td span','h1'].map(s=>getComputedStyle(document.querySelector(s)!).fontFamily));
 for (let attempt=0;attempt<2;attempt++) {
  const status=await readTokensStatus(dir);
  const draft=tokenDraft({...EMPTY_DRAFT,fonts:{body:'system',heading:'system'}}, status.values);
  await page.setContent('<style>'+await readFile(join(dir,TOKENS_FILE),'utf8')+'</style>'+html);
  const protectedBefore=(await observe()).slice(0,6);
  await page.addStyleTag({content:tokenLayer(draft.tokens)});
  const trial=await observe();
  assert.deepEqual(trial.slice(0,6),protectedBefore,'body preview cannot change other roles through inheritance');
  assert.deepEqual(trial.slice(6),['system-ui, sans-serif','system-ui, sans-serif','system-ui, sans-serif']);
  await saveTokens(dir,draft.tokens);
  await page.setContent('<style>'+await readFile(join(dir,TOKENS_FILE),'utf8')+'</style>'+html);
  assert.deepEqual(await observe(),trial,'saved scopes match the preview after reloading');
 }
});
