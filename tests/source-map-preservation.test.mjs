import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const deploy = readFileSync(new URL('../.github/workflows/deploy-pages.yml', import.meta.url), 'utf8');

test('hidden layers and hidden folders are excluded as a mandatory import invariant', () => {
  assert.match(app, /SASourceVisibility/);
  assert.match(app, /getLayerExclusionReason\(layer,parentVisible,inheritedExcludedReason\)/);
  assert.match(app, /record\.excludedReason=exclusionReason/);
  assert.match(app, /shouldIncludeAttachment\(x,selectionOnly\)/);
  assert.match(page, /id="ignoreHidden" type="checkbox" checked disabled/);
  assert.match(page, /Always exclude hidden layers and folders from Spine import/);
  assert.match(page, /\.\/visibility-policy\.js\?v=20261222b/);
});


test('background PSD layers remain in the source map when excluded from animation', () => {
  assert.doesNotMatch(app, /if\s*\(ignoreBg\s*&&[\s\S]{0,120}?\)\s*continue/);
  assert.match(app, /record\.excludedReason\s*=\s*['"]background-layer['"]/);
  assert.match(app, /walk\(layer,depth\+1,visible,\[\.\.\.groupPath,sourceName\],\x27background-layer\x27,effectiveOpacity,suppressAttachments\)/);
  assert.match(page, /Exclude Background layer from animation/);
});

test('ignored and Background groups preserve descendants without animating them', () => {
  assert.match(app, /function walk\(group,depth=0,parentVisible=true,groupPath=\[\],inheritedExcludedReason=null,parentOpacity=1,suppressAttachments=false\)/);
  assert.match(app, /record\.excludedReason=exclusionReason/);
  assert.match(app, /walk\(layer,depth\+1,visible,\[\.\.\.groupPath,sourceName\],'ignore-tag',effectiveOpacity,suppressAttachments\)/);
  assert.match(app, /walk\(layer,depth\+1,visible,\[\.\.\.groupPath,sourceName\],'background-layer',effectiveOpacity,suppressAttachments\)/);
  assert.match(app, /walk\(layer,depth\+1,visible,\[\.\.\.groupPath,sourceName\],exclusionReason,effectiveOpacity,suppressAttachments\)/);
});


test('priority browser PSD parser rasterizes supported layer effects and preserves expanded offsets',()=>{
  assert.match(page, /\.\/layer-effects\.js/);
  assert.match(app, /window\.SpineLayerEffects/);
  assert.match(app, /rasterizeLayerEffects\(/);
  assert.match(app, /function applyOpacity\(source,opacity\)/);
  assert.match(app, /applyOpacity\(rawCanvas,Math\.max\(0,Math\.min\(1,effectiveOpacity\)\)\)/);
  assert.match(app, /parentOpacity=1/);
  assert.match(app, /effectOffset\.x\+attachment\.offset\.x/);
  assert.match(app, /effectOffset\.y\+attachment\.offset\.y/);
  assert.match(app, /const children=group\.children\|\|\[\]/);
  assert.match(app, /const renderLayerOrder=items=>/);
  assert.match(app, /for\(const layer of items\)if\(layer\.visible\)context\.drawImage/);
  assert.match(app, /const forwardCanvas=renderLayerOrder\(flat\),reverseCanvas=renderLayerOrder\(flat\.slice\(\)\.reverse\(\)\)/);
  assert.match(app, /if\(auditStatus==='mismatch'\)addUnsupported\('PSD composite'/);
  assert.match(app, /rasterizedFromSmartObject/);
  assert.match(app, /Smart Object does not expose rasterized pixel content/);
  assert.doesNotMatch(app, /hasData\(layer\.smartObject\).*addUnsupported/);
  assert.match(app, /mismatchRatio:mismatchPixels\/totalPixels/);
  assert.doesNotMatch(app, /hasData\(layer\.effects\)\)addUnsupported\(name,'layer effects and filter masks are not supported'\)/);
});

test('priority ag-psd parser keeps decoded pixel buffers as ImageData to avoid canvas premultiplied-alpha loss',()=>{
  assert.match(app,/readPsd\(buffer,\{skipThumbnail:true,useImageData:true\}\)/);
  assert.match(app,/image\.data&&Number\.isFinite\(image\.width\)&&Number\.isFinite\(image\.height\)/);
  assert.match(app,/new ImageData\(new Uint8ClampedArray\(image\.data\),image\.width,image\.height\)/);
});

test('translucent groups are allowed only when child alpha is disjoint',()=>{
  assert.match(page,/\.\/group-composition\.js\?v=20261222c/);
  assert.match(app,/Mandatory PSD group-composition safety check failed to load/);
  assert.match(app,/hasNonUnitGroupOpacity\(layer\)/);
  assert.match(app,/function renderIsolatedGroup\(group\)/);
  assert.match(app,/isIsolatedGroupComposite:true/);
  assert.match(app,/record\.kind='group-composite'/);
  assert.match(app,/compositeIsolatedGroup\(\s*\[\{x:0,y:0,width:inner\.width,height:inner\.height,data\}\],inner\.width,inner\.height,opacity\)/);
  assert.doesNotMatch(app,/isolated group opacity overlaps child pixels; independent Spine attachments cannot preserve Photoshop compositing/);
});


test('isolated group opacity is distributed only when visible child alpha does not overlap',()=>{
  assert.match(app,/function canDistributeGroupOpacity\(group,parentVisible\)/);
  assert.match(app,/hasOverlappingAlpha\(rasterLayers\)/);
  assert.match(app,/totalPixels>25000000/);
  assert.match(app,/rasterLayers.length>=250/);
  assert.match(app,/catch\(_\)\{return false;\}/);
  assert.match(app,/toLowerCase\(\)==='pass through'/);
});

test('nested isolated groups are not translated twice after full-canvas compositing',()=>{
  assert.match(app,/const isNestedGroup=Array\.isArray\(node\.children\)&&node\.children\.length>0/);
  assert.match(app,/x:isNestedGroup\?0:Number\(node\.left\|\|0\),y:isNestedGroup\?0:Number\(node\.top\|\|0\)/);
});

test('vector masks and vector fills are accepted only when their visible alpha is already rasterized',()=>{
  assert.match(page,/\.\/vector-mask\.js\?v=20261222b/);
  assert.match(deploy,/vector-mask\.js/);
  assert.match(app,/function vectorMaskIsBakedIntoPixels\(layer,source\)/);
  assert.match(app,/window\.SAVectorMask\?\.maskContainsAlpha/);
  assert.match(app,/const hasVectorMask=hasData\(layer\.vectorMask\),activeVectorMask=hasVectorMask&&layer\.vectorMask\.disable!==true/);
  assert.match(app,/const bakedVectorMask=activeVectorMask&&vectorMaskIsBakedIntoPixels\(layer,source\)/);
  assert.match(app,/vector fill or shape pixels are not proven rasterized/);
  assert.match(app,/inspectFeatures\(layer,sourceName,rawCanvas\)/);
});