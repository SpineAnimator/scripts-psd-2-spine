import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {maskContainsAlpha}=require('../vector-mask.js');

test('accepts source alpha fully contained by the rasterized vector mask',()=>{
 const source=Uint8ClampedArray.from([0,0,0,255,0,0,0,128,0,0,0,0]);
 const mask=Uint8ClampedArray.from([0,0,0,255,0,0,0,136,0,0,0,0]);
 assert.equal(maskContainsAlpha(source,mask,3,1),true);
});
test('rejects a vector mask that would remove any visible source pixel',()=>{
 const source=Uint8ClampedArray.from([0,0,0,255,0,0,0,255]);
 const mask=Uint8ClampedArray.from([0,0,0,255,0,0,0,128]);
 assert.equal(maskContainsAlpha(source,mask,2,1),false);
});
test('accepts empty source alpha because the mask cannot change visible pixels',()=>{
 const source=new Uint8ClampedArray(16);
 const mask=new Uint8ClampedArray(16);
 assert.equal(maskContainsAlpha(source,mask,2,2),true);
});
test('rejects malformed mask buffers and invalid dimensions',()=>{
 assert.throws(()=>maskContainsAlpha(new Uint8Array(3),new Uint8Array(3),1,1),/RGBA/);
 assert.throws(()=>maskContainsAlpha(new Uint8Array(4),new Uint8Array(4),0,1),/dimensions/);
});

test('allows only tiny aggregate antialias loss and rejects material vector-mask alpha loss',()=>{
 const source=new Uint8ClampedArray(1000*4),mask=new Uint8ClampedArray(1000*4);
 for(let i=0;i<1000;i++){source[i*4+3]=255;mask[i*4+3]=255;}
 mask[3]=231;
 assert.equal(maskContainsAlpha(source,mask,1000,1,24),true);
 const oneSource=Uint8ClampedArray.from([0,0,0,160]);
 const oneMask=Uint8ClampedArray.from([0,0,0,136]);
 assert.equal(maskContainsAlpha(oneSource,oneMask,1,1,24),false,'a small per-pixel loss is not safe when it affects the whole layer');
 const largerSource=Uint8ClampedArray.from([0,0,0,161]);
 assert.equal(maskContainsAlpha(largerSource,oneMask,1,1,24),false,'per-pixel alpha loss above tolerance is rejected');
});