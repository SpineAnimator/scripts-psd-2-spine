import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = resolve(process.cwd());
let server;
const mime = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8" };
server = createServer((req,res)=>{
  try {
    const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    let file=resolve(root,"."+pathname);
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403).end();return;}
    if(statSync(file).isDirectory())file=resolve(file,"index.html");
    res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream","cache-control":"no-store"});
    res.end(readFileSync(file));
  } catch { res.writeHead(404).end("Not found"); }
});
await new Promise((resolveListen,reject)=>{server.once("error",reject);server.listen(4178,"127.0.0.1",resolveListen);});
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
try {
  const page=await browser.newPage();
  await page.addInitScript(()=>{window.__SA_DEBUG_PSD__=true;});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const response=await page.goto("http://127.0.0.1:4178/",{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200);
  await page.waitForFunction(()=>!!window.agPsd?.writePsd&&!!window.agPsd?.readPsd&&!!window.SAGroupComposition);
  const result=await page.evaluate(()=>{
    const px=(rgba)=>({width:1,height:1,data:Uint8Array.from(rgba)});
    const merged=new Uint8Array(300*200*4);
    merged.set([255,0,0,128],(50*300+50)*4);
    const source={
      width:300,height:200,
      // Authoritative merged pixel is at a non-zero canvas offset to catch nested-group double translation.
      imageData:{width:300,height:200,data:merged},
      children:[{
        name:"isolated half-opacity group",left:50,top:50,right:51,bottom:51,opacity:0.5,blendMode:"normal",children:[
          {name:"nested group",left:50,top:50,right:51,bottom:51,opacity:1,blendMode:"normal",children:[
            {name:"[ignore] green marker",left:50,top:50,right:51,bottom:51,imageData:px([0,255,0,255])},
            {name:"top red",left:50,top:50,right:51,bottom:51,imageData:px([255,0,0,255])},
            {name:"bottom blue",left:50,top:50,right:51,bottom:51,imageData:px([0,0,255,255])}
          ]}
        ]
      }]
    };
    const written=window.agPsd.writePsd(source);
    // ag-psd's writer returns an ArrayBuffer; Array.from(ArrayBuffer) is empty.
    // Normalize explicitly before crossing the Playwright page boundary.
    const bytes=written instanceof ArrayBuffer ? new Uint8Array(written) : ArrayBuffer.isView(written) ? new Uint8Array(written.buffer,written.byteOffset,written.byteLength) : new Uint8Array(written);
    const parsed=window.agPsd.readPsd(bytes,{useImageData:true,skipThumbnail:true});
    const group=parsed.children[0];
    const nested=group.children[0];
    const ignored=nested.children[0].imageData;
    const top=nested.children[1].imageData;
    const bottom=nested.children[2].imageData;
    const layers=[
      {x:50,y:50,width:1,height:1,data:bottom.data},
      {x:50,y:50,width:1,height:1,data:top.data}
    ];
    const overlap=window.SAGroupComposition.hasOverlappingAlpha(layers);
    const composite=window.SAGroupComposition.compositeIsolatedGroup(layers,300,200,group.opacity);
    const sample=(50*300+50)*4;
    return {
      groupOpacity:group.opacity,
      childCount:group.children.length,
      nestedChildCount:nested.children.length,
      overlap,
      composite:Array.from(composite.slice(sample,sample+4)),
      parsedChildAlpha:[ignored.data[3],top.data[3],bottom.data[3]],
      psdBytes:Array.from(bytes)
    };
  });
  assert.ok(Math.abs(result.groupOpacity-(128/255))<1e-9,"ag-psd stores 50% opacity as byte 128/255");
  assert.equal(result.childCount,1);
  assert.equal(result.nestedChildCount,3);
  assert.equal(result.overlap,true,"nested fixture must contain genuinely overlapping opaque children");
  assert.deepEqual(result.parsedChildAlpha,[255,255,255]);
  assert.deepEqual(result.composite,[255,0,0,128],"[ignore] children must be excluded while nested offsets and group opacity remain correct");
  const fixtureBuffer=Buffer.from(result.psdBytes);
  await page.locator("#sourceFile").setInputFiles({
    name:"isolated-group-overlap.psd",
    mimeType:"image/vnd.adobe.photoshop",
    buffer:fixtureBuffer
  });
  await page.waitForFunction(()=>{
    const state=document.querySelector("#previewState")?.textContent||"";
    return ["BROWSER PARSED","SOURCE NEEDS REVIEW","PREPARE FAILED"].includes(state);
  },{timeout:15000});
  const appStatus=await page.locator("#leftStatus").textContent();
  const warning=await page.locator("#layerWarning").textContent();
  const layerCount=await page.locator("#layerCount").textContent();
  const diagnostics=await page.evaluate(()=>({audit:window.__saPsdAudit,unsupported:window.__saPsdUnsupported}));
  console.log("ISOLATED_GROUP_DIAGNOSTICS "+JSON.stringify({appStatus,warning,layerCount,diagnostics}));
  assert.match(appStatus,/reconstructed 1 visible raster layers/,`overlapping isolated group must become one Spine attachment; warning=${warning}; diagnostics=${JSON.stringify(diagnostics)}`);
  assert.match(appStatus,/Composite audit: exact/,"single group attachment must reproduce the PSD merged composite exactly");
  assert.equal(warning,"");
  assert.match(layerCount,/1 raster/);
  assert.deepEqual(errors,[]);
  console.log("ISOLATED_GROUP_PSD_E2E_PASS "+JSON.stringify({...result,psdBytes:undefined,appStatus,layerCount}));
} finally {
  await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
