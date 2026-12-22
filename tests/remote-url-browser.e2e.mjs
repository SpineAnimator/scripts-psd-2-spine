import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = resolve(process.cwd());
const liveUrl = process.env.SA_PAGES_URL;
let server = null;
const fixtureUrl = "https://raw.githubusercontent.com/Agamnentzar/ag-psd/b6c0a36d7792c1a87cf32573f52cabd1fa0dbf63/test/read/layers/src.psd";
const mime = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8"};
if(!liveUrl) server = createServer((req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    let file=resolve(root,"."+pathname);
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
    if(statSync(file).isDirectory())file=resolve(file,"index.html");
    res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream","cache-control":"no-store"});
    res.end(readFileSync(file));
  }catch{res.writeHead(404).end("Not found");}
});
if(server) await new Promise((resolveListen,reject)=>{server.once("error",reject);server.listen(4177,"127.0.0.1",resolveListen);});
const baseUrl = liveUrl || "http://127.0.0.1:4177/";
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  const response=await page.goto(baseUrl,{waitUntil:"domcontentloaded",timeout:30000});
  assert.equal(response.status(),200);
  await page.waitForFunction(()=>!!window.agPsd?.readPsd, null,{timeout:30000});
  await page.locator("#sourceUrl").fill(fixtureUrl);
  await page.locator("#loadUrl").click();
  await page.waitForFunction(()=>{
    const name=document.querySelector("#fileName")?.textContent||"";
    return name==="src.psd" && document.querySelector("#fileInfo")?.classList.contains("show");
  },null,{timeout:60000});
  await page.waitForFunction(()=>{
    const dimensions=document.querySelector("#previewDimensions")?.textContent||"";
    const state=document.querySelector("#previewState")?.textContent||"";
    return dimensions!=="No image" || state==="PREPARE FAILED";
  },null,{timeout:60000});
  const dimensions=await page.locator("#previewDimensions").textContent();
  const status=await page.locator("#leftStatus").textContent();
  assert.notEqual(dimensions,"No image","downloaded real PSD must be handed to the browser parser and rendered");
  assert.ok(!/URL import failed|Failed to fetch|CORS/i.test(status),status);
  assert.deepEqual(errors,[],"browser must not raise uncaught exceptions");
  console.log("REMOTE_PSD_URL_BROWSER_E2E_PASS "+JSON.stringify({baseUrl,fixtureUrl,filename:"src.psd",dimensions,status:status.slice(0,240)}));
}finally{
  await browser.close();
  if(server) await new Promise(resolveClose=>server.close(resolveClose));
}
