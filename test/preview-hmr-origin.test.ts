import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket, { WebSocketServer } from 'ws';
import { startPreviewProxy } from '../server/preview-proxy.ts';

test('same-origin preview HMR reaches the dev server as its own origin without trusting external origins', async t => {
 const server=createServer();const sockets=new WebSocketServer({server});
 t.after(()=>{for(const client of sockets.clients)client.terminate();sockets.close();server.close()});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const target=`http://localhost:${(server.address() as AddressInfo).port}`;
 sockets.on('connection',(socket,request)=>socket.send(request.headers.origin??''));
 const proxy=await startPreviewProxy(target,[]);t.after(()=>proxy.close());
 for(const origin of [new URL(proxy.url).origin,'https://external.test']) {
  const socket=new WebSocket(proxy.url.replace('http:','ws:')+'_next/hmr',{origin});t.after(()=>socket.terminate());
  const received=await new Promise<string>((resolve,reject)=>{socket.once('message',message=>resolve(message.toString()));socket.once('error',reject)});
  assert.equal(received,origin==='https://external.test'?origin:target,'only requests from the proxy itself may be translated');
  socket.close();
 }
});
