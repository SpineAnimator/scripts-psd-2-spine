import test from "node:test";
import assert from "node:assert/strict";
import remoteSource from "../remote-source.js";

const { validateRemotePsdUrl, loadRemotePsd } = remoteSource;
const validHeader = Uint8Array.from([0x38,0x42,0x50,0x53,0,1,0,0,0,0,0,0]);
const response = (bytes, overrides={}) => ({
  ok:true,status:200,type:"cors",url:"https://files.example.net/assets/hero.psd",
  headers:new Headers({"content-length":String(bytes.length),"content-disposition":'attachment; filename="hero.psd"',...(overrides.headers||{})}),
  body:null,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),
  ...overrides
});

test("accepts an HTTPS direct-file URL and normalizes its fragment", () => {
  assert.equal(validateRemotePsdUrl("https://cdn.example.net/hero.psd#preview").href,"https://cdn.example.net/hero.psd");
});
test("rejects non-HTTPS URLs, embedded credentials, unsafe hosts and alternate ports", () => {
  for (const value of [
    "http://cdn.example.net/hero.psd",
    "https://user:pass@cdn.example.net/hero.psd",
    "https://localhost/hero.psd",
    "https://127.0.0.1/hero.psd",
    "https://192.168.1.20/hero.psd",
    "https://[::1]/hero.psd",
    "https://service.local/hero.psd",
    "https://cdn.example.net:8443/hero.psd"
  ]) assert.throws(() => validateRemotePsdUrl(value), undefined, value);
});
test("downloads PSD bytes without cookies and returns a named File", async () => {
  let request;
  const file = await loadRemotePsd("https://files.example.net/assets/hero.psd", {
    fetchImpl:async (url,options)=>{request={url,options};return response(validHeader);},
    FileImpl:File, maxBytes:1024
  });
  assert.equal(file.name,"hero.psd");
  assert.equal(file.size,validHeader.length);
  assert.equal(request.options.credentials,"omit");
  assert.equal(request.options.mode,"cors");
  assert.equal(request.options.referrerPolicy,"no-referrer");
  assert.equal(request.options.method,"GET");
});
test("rejects an oversized Content-Length before reading the body", async () => {
  await assert.rejects(loadRemotePsd("https://files.example.net/hero.psd",{
    fetchImpl:async()=>response(validHeader,{headers:new Headers({"content-length":"2048"})}),
    FileImpl:File,maxBytes:1024
  }),/exceeds the 1024 byte limit/);
});
test("rejects a streamed response that crosses the byte limit", async () => {
  const chunks=[validHeader,new Uint8Array(20)];
  const fakeResponse=response(validHeader);
  fakeResponse.headers=new Headers();
  fakeResponse.body={getReader(){let i=0;return {async read(){return i<chunks.length?{done:false,value:chunks[i++]}:{done:true};},async cancel(){}};}};
  await assert.rejects(loadRemotePsd("https://files.example.net/hero.psd",{
    fetchImpl:async()=>fakeResponse,FileImpl:File,maxBytes:16
  }),/exceeds the 16 byte limit/);
});
test("rejects a response with a non-PSD signature", async () => {
  await assert.rejects(loadRemotePsd("https://files.example.net/hero.psd",{
    fetchImpl:async()=>response(new Uint8Array([1,2,3,4,5,6,7,8])),FileImpl:File,maxBytes:1024
  }),/valid PSD or PSB signature/);
});
test("rejects a redirect target that is not HTTPS", async () => {
  await assert.rejects(loadRemotePsd("https://files.example.net/hero.psd",{
    fetchImpl:async()=>response(validHeader,{url:"http://127.0.0.1/hero.psd"}),FileImpl:File,maxBytes:1024
  }),/HTTPS/);
});
