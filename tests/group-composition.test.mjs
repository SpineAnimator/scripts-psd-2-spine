import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {hasOverlappingAlpha,compositeIsolatedGroup}=require('../group-composition.js');
const layer=(x,y,width,height,rgba)=>({x,y,width,height,data:Uint8ClampedArray.from(rgba)});
test('detects actual alpha overlap but ignores transparent pixels and touching edges',()=>{
  const a=layer(0,0,2,1,[255,0,0,255,0,0,0,0]);
  const b=layer(1,0,2,1,[0,0,255,255,0,255,0,255]);
  assert.equal(hasOverlappingAlpha([a,b]),false);
  const c=layer(0,0,1,1,[0,255,0,255]);
  assert.equal(hasOverlappingAlpha([a,c]),true);
});
test('isolated group opacity is applied once after child compositing',()=>{
  const red=layer(0,0,1,1,[255,0,0,255]);
  const blue=layer(0,0,1,1,[0,0,255,255]);
  const isolated=compositeIsolatedGroup([red,blue],1,1,0.5);
  assert.deepEqual(Array.from(isolated),[0,0,255,128]);
  const perLayer=compositeIsolatedGroup([
    {...red,data:Uint8ClampedArray.from([255,0,0,128])},
    {...blue,data:Uint8ClampedArray.from([0,0,255,128])}
  ],1,1,1);
  assert.notDeepEqual(Array.from(perLayer),Array.from(isolated));
  assert.equal(isolated[3],128);
});
test('child order is explicit source-over order: later children cover earlier children',()=>{
  const red=layer(0,0,1,1,[255,0,0,255]);
  const blue=layer(0,0,1,1,[0,0,255,255]);
  assert.deepEqual(Array.from(compositeIsolatedGroup([red,blue],1,1,1)),[0,0,255,255]);
  assert.deepEqual(Array.from(compositeIsolatedGroup([blue,red],1,1,1)),[255,0,0,255]);
});
test('preserves source-over color for translucent child pixels',()=>{
  const blue=layer(0,0,1,1,[0,0,255,255]);
  const red=layer(0,0,1,1,[255,0,0,128]);
  assert.deepEqual(Array.from(compositeIsolatedGroup([blue,red],1,1,1)),[128,0,127,255]);
});
test('composites translated child bounds and clips to the group canvas',()=>{
  const red=layer(-1,0,2,1,[255,0,0,255,255,0,0,255]);
  const blue=layer(1,0,1,1,[0,0,255,255]);
  const out=compositeIsolatedGroup([red,blue],2,1,1);
  assert.deepEqual(Array.from(out),[255,0,0,255,0,0,255,255]);
});
test('rejects malformed buffers and invalid opacity',()=>{
  assert.throws(()=>hasOverlappingAlpha([layer(0,0,1,1,[0,0,0])]),/Invalid RGBA/);
  assert.throws(()=>compositeIsolatedGroup([],1,1,1.1),/opacity/);
});

test('flags non-unit opacity on groups for fail-closed parser handling',()=>{
  const {hasNonUnitGroupOpacity}=require('../group-composition.js');
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:0.5}),true);
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:1}),false);
  assert.equal(hasNonUnitGroupOpacity({children:[{}]}),false);
  assert.equal(hasNonUnitGroupOpacity({opacity:0.5}),false);
  assert.equal(hasNonUnitGroupOpacity({children:[],opacity:0.5}),false);
});

test('nested isolated groups apply each group opacity at its own boundary',()=>{
  const red=layer(0,0,1,1,[255,0,0,255]);
  const blue=layer(0,0,1,1,[0,0,255,255]);
  // Inner group is composited first; the outer group then applies its opacity once.
  const inner=compositeIsolatedGroup([red,blue],1,1,0.5);
  const outer=compositeIsolatedGroup([{x:0,y:0,width:1,height:1,data:inner}],1,1,0.5);
  assert.deepEqual(Array.from(outer),[0,0,255,64]);
});
test('PSD top-to-bottom child arrays must be reversed before source-over compositing',()=>{
  const top=layer(0,0,1,1,[255,0,0,255]);
  const bottom=layer(0,0,1,1,[0,0,255,255]);
  // ag-psd exposes PSD children top-to-bottom; compositor input is back-to-front.
  assert.deepEqual(Array.from(compositeIsolatedGroup([bottom,top],1,1,1)),[255,0,0,255]);
});

test('normalizes ag-psd 0..255 group opacity as well as normalized 0..1 opacity',()=>{
  const {hasNonUnitGroupOpacity}=require('../group-composition.js');
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:255}),false);
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:128}),true);
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:0}),true);
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:1}),false);
  assert.equal(hasNonUnitGroupOpacity({children:[{}],opacity:0.5}),true);
});


test('bounds overlap analysis memory to the same 25-megapixel safety ceiling as PSD parsing',()=>{
  const a=layer(0,0,1,1,[255,0,0,255]);
  const b=layer(5000,5000,1,1,[0,0,255,255]);
  assert.throws(()=>hasOverlappingAlpha([a,b]),/25-megapixel/);
});

test('handles the maximum supported layer count without pairwise full-canvas scans',()=>{
  const layers=Array.from({length:250},(_,index)=>{
    const data=new Uint8ClampedArray(64*64*4);
    const pixel=index;
    data[pixel*4+3]=255;
    return {x:0,y:0,width:64,height:64,data};
  });
  assert.equal(hasOverlappingAlpha(layers),false);
});


test('bounds total scanned layer pixels even when their union canvas is small',()=>{
  const width=3600,height=3600;
  const data={length:width*height*4};
  const a={x:0,y:0,width,height,data};
  const b={x:0,y:0,width,height,data};
  assert.throws(()=>hasOverlappingAlpha([a,b]),/25-megapixel pixel-work limit/);
});
