import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import { DESIGN_TOKENS, TOKENS_FILE } from '../server/design-tokens.ts';
import { readTokensStatus, saveTokens } from '../server/tokens-file.ts';
import { startPreviewProxy } from '../server/preview-proxy.ts';

test('font roles highlight before selection, body saves independently, and failed loads cannot be saved as success', { timeout: 30_000 }, async t => {
 const root = resolve('.');
 const dir = await mkdtemp(join(root, '.font-workflow-'));
 t.after(() => rm(dir, { recursive: true, force: true }));
 await mkdir(join(dir, 'src'));
 await writeFile(join(dir, TOKENS_FILE), ':root {\n' + DESIGN_TOKENS.map(x => `${x.name}: ${x.name.includes('font-') ? 'monospace' : '0'};`).join('\n') + '\n}');
 await writeFile(join(dir, 'site.html'), '<link rel="stylesheet" href="/src/design-tokens.css"><style>h1,button{font-family:monospace}p,td,td span{font-family:serif}</style><h1>Heading</h1><p>Paragraph <a href="#">body link</a></p><table><tr><td><span>Table text</span></td></tr></table><button>Control</button><pre><code>Code</code></pre>');
 await writeFile(join(dir, 'index.html'), '<div id="root"></div><script type="module" src="/entry.tsx"></script>');
 await writeFile(join(dir, 'entry.tsx'), `
 import React, {useRef} from 'react'; import {createRoot} from 'react-dom/client';
 import {PolishPanel} from '/@fs/${root}/web/src/polish/PolishPanel.tsx';
 import {usePreviewControl} from '/@fs/${root}/web/src/usePreviewControl.ts';
 function App(){const frame=useRef(null); const url=new URLSearchParams(location.search).get('preview'); const preview=usePreviewControl(frame,url);
 return <><iframe title="Preview" ref={frame} src={url}/><PolishPanel locale="zh" project={{dir:${JSON.stringify(dir)},previewUrl:url}} preview={preview} callModule={async(module,action,payload)=>{const res=await fetch('/api/'+action,{method:'POST',body:JSON.stringify(payload)});if(!res.ok)throw new Error(await res.text());return res.json()}} submitToAi={()=>{}} showChat={()=>{}}/></>}
 createRoot(document.getElementById('root')).render(<App/>);`);
 const server = await createServer({ root: dir, configFile: false, plugins: [react(), { name: 'font-test-api', configureServer(server) {
 server.middlewares.use('/api', async (req, res) => {
  try { let body=''; for await (const part of req) body+=part; const payload=JSON.parse(body||'{}'); const result=req.url==='/status'?await readTokensStatus(dir):await saveTokens(dir,payload.values,payload.fontImports); res.setHeader('content-type','application/json'); res.end(JSON.stringify(result)); }
  catch(error){res.statusCode=500;res.end(String(error));}
 });
 } }], resolve: { dedupe: ['react', 'react-dom'] }, server: { port: 0, fs: { allow: [root, dir] } } });
 await server.listen(); t.after(() => server.close());
 const origin = server.resolvedUrls!.local[0]!;
 const statusResponse = await fetch(origin + 'api/status', { method: 'POST', body: '{}' });
 assert.equal(statusResponse.status, 200, 'the acceptance fixture exposes the real tokens API');
 assert.equal((await statusResponse.json()).organized, true);
 const proxy = await startPreviewProxy(origin, [new URL(origin).origin]); t.after(() => proxy.close());
 const browser = await chromium.launch(); t.after(() => browser.close());
 const page = await browser.newPage();
 await page.goto(origin+'?preview='+encodeURIComponent(proxy.url+'site.html'));
 const frame = page.frameLocator('iframe');
 await page.getByRole('button',{name:'标题',exact:true}).waitFor();
 await frame.locator('h1').waitFor();
 const previewFrame = page.frames().find(f=>f.url().startsWith(proxy.url))!;
 await previewFrame.waitForFunction(()=>getComputedStyle(document.querySelector('h1')!).outlineStyle==='dashed', undefined, {timeout: 3000});
 await page.getByRole('button',{name:'正文',exact:true}).click();
 await page.getByRole('button',{name:'系统默认',exact:true}).click();
 await page.getByText(/逐字字形未验证/).waitFor();
 const savedChange = new Promise<void>(resolve => server.watcher.once('change', () => resolve()));
 await page.getByRole('button',{name:'保存',exact:true}).click();
 await page.getByText('已写入设计设置文件').waitFor();
 const css = await readFile(join(dir,TOKENS_FILE),'utf8');
 assert.ok(!css.includes('outline'), 'scope outlines are never persisted');
 await savedChange;
 await Promise.all([previewFrame.waitForNavigation({ waitUntil: 'load' }), frame.locator('body').evaluate(() => location.reload())]);
 await frame.locator('td span').waitFor();
 assert.equal(await frame.locator('td span').evaluate(el=>getComputedStyle(el).fontFamily), 'system-ui, sans-serif');
 assert.equal(await frame.locator('h1').evaluate(el=>getComputedStyle(el).fontFamily), 'monospace');
 assert.equal(await frame.locator('button').evaluate(el=>getComputedStyle(el).fontFamily), 'monospace');
 await page.getByRole('tab',{name:'组件',exact:true}).click();
 await previewFrame.waitForFunction(()=>getComputedStyle(document.querySelector('td')!).outlineStyle!=='dashed');
 await page.getByRole('tab',{name:'字体',exact:true}).click();
 await page.route('https://fonts.googleapis.com/**', route=>route.abort());
 await page.getByRole('button',{name:/快乐圆体/}).click();
 await page.getByText(/无法.*字体|字体.*失败/).first().waitFor();
 assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isDisabled(),true);
 assert.equal(await readFile(join(dir,TOKENS_FILE),'utf8'),css,'failed preview does not write the project');
});
