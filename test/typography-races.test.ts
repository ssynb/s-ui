import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';

test('font selections cannot save pending or superseded loads, saving locks selection, and empty roles cannot save', {timeout:30_000}, async t => {
 const root=resolve('.');const dir=await mkdtemp(join(root,'.font-races-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(join(dir,'index.html'),'<div id="root"></div><script type="module" src="/entry.tsx"></script>');
 await writeFile(join(dir,'entry.tsx'),`
 import React from 'react';import {createRoot} from 'react-dom/client';import {PolishPanel} from '/@fs/${root}/web/src/polish/PolishPanel.tsx';
 let family='monospace';window.applied=[];
 const status={organized:true,values:{'--sui-font-sans':'monospace','--sui-font-heading':'monospace'},fontImports:[],missing:[]};
 const preview={ready:true,pageHref:'http://preview/claims',loadFonts:()=>new Promise(resolve=>window.releaseFont=resolve),applyLayer:async(id,css)=>{if(id==='polish-tokens'){const m=css.match(/--sui-font-heading: ([^;]+);/);if(m){family=m[1];window.applied.push(family)}}},clearLayer:async()=>{},clearAll:async()=>{},inspect:async()=>({url:'http://preview/claims',components:[],fonts:[],colors:[],typography:{heading:{count:1,families:[family],available:true,sample:'Heading'},body:{count:1,families:['monospace'],available:true,sample:'Body'},ui:{count:0,families:[],available:true,sample:''}}})};
 const callModule=async(module,action,payload)=>{if(action==='status')return status;await new Promise(resolve=>window.releaseSave=resolve);Object.assign(status.values,payload.values);return {...status}};
 createRoot(document.getElementById('root')).render(<PolishPanel locale="zh" project={{dir:${JSON.stringify(dir)},previewUrl:'http://preview'}} preview={preview} callModule={callModule} submitToAi={()=>{}} showChat={()=>{}}/>);`);
 const server=await createServer({root:dir,configFile:false,plugins:[react()],resolve:{dedupe:['react','react-dom']},server:{port:0,fs:{allow:[root,dir]}}});await server.listen();t.after(()=>server.close());
 const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();await page.goto(server.resolvedUrls!.local[0]!);
 await page.getByRole('button',{name:/毛笔手写/}).click();
 await page.waitForFunction(()=>typeof (window as any).releaseFont==='function');
 assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isDisabled(),true,'loading is not ready to save');
 await page.getByRole('button',{name:'系统默认',exact:true}).click();
 await page.evaluate(()=>(window as any).releaseFont());
 await page.getByText(/逐字字形未验证/).waitFor();
 assert.deepEqual(await page.evaluate(()=>(window as any).applied),['system-ui, sans-serif'],'superseded fonts never reach the page');
 await page.getByRole('button',{name:'保存',exact:true}).click();
 await page.waitForFunction(()=>typeof (window as any).releaseSave==='function');
 assert.equal(await page.getByRole('button',{name:/快乐圆体/}).isDisabled(),true,'selection cannot change while the saved snapshot is being verified');
 assert.equal(await page.getByRole('button',{name:'全部还原',exact:true}).isDisabled(),true);
 await page.evaluate(()=>(window as any).releaseSave());
 await page.getByText('已写入设计设置文件').waitFor();
 await page.getByRole('button',{name:'界面控件',exact:true}).click();
 await page.getByRole('button',{name:'系统默认',exact:true}).click();
 await page.getByText(/当前页面没有对应文字/).waitFor();
 assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isDisabled(),true,'a role with no text is not reported as applied');
});
