(function(root){
  'use strict';
  function validateLayer(layer){
    if(!layer||!Number.isInteger(layer.width)||!Number.isInteger(layer.height)||layer.width<1||layer.height<1||
      !Number.isInteger(layer.x)||!Number.isInteger(layer.y)||!layer.data||layer.data.length!==layer.width*layer.height*4)
      throw new TypeError('Invalid RGBA layer geometry or pixel buffer.');
  }
  function hasOverlappingAlpha(layers){
    let scannedPixels=0;
    for(const layer of layers){
      validateLayer(layer);
      scannedPixels+=layer.width*layer.height;
      if(!Number.isSafeInteger(scannedPixels)||scannedPixels>25000000)
        throw new RangeError('Group overlap analysis exceeds the 25-megapixel pixel-work limit.');
    }
    if(layers.length<2)return false;
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const layer of layers){
      minX=Math.min(minX,layer.x);minY=Math.min(minY,layer.y);
      maxX=Math.max(maxX,layer.x+layer.width);maxY=Math.max(maxY,layer.y+layer.height);
    }
    const width=maxX-minX,height=maxY-minY;
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>25000000)
      throw new RangeError('Group overlap canvas exceeds the 25-megapixel safety limit.');
    // A single occupancy map makes the check linear in source pixel count,
    // rather than comparing every pair of layer rectangles and rescanning them.
    const occupied=new Uint8Array(width*height);
    for(const layer of layers){
      for(let y=0;y<layer.height;y++){
        const sourceRow=y*layer.width;
        const targetRow=(layer.y-minY+y)*width+(layer.x-minX);
        for(let x=0;x<layer.width;x++){
          if(layer.data[(sourceRow+x)*4+3]===0)continue;
          const target=targetRow+x;
          if(occupied[target])return true;
          occupied[target]=1;
        }
      }
    }
    return false;
  }
  function compositeIsolatedGroup(layers,width,height,opacity){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>25000000)
      throw new RangeError('Invalid group canvas dimensions.');
    if(!Number.isFinite(opacity)||opacity<0||opacity>1)throw new RangeError('Group opacity must be 0..1.');
    const out=new Uint8ClampedArray(width*height*4);
    for(const layer of layers){
      validateLayer(layer);
      for(let y=0;y<layer.height;y++)for(let x=0;x<layer.width;x++){
        const gx=layer.x+x,gy=layer.y+y;
        if(gx<0||gy<0||gx>=width||gy>=height)continue;
        const si=(y*layer.width+x)*4,di=(gy*width+gx)*4;
        const sa=layer.data[si+3]/255,da=out[di+3]/255;
        if(sa===0)continue;
        const oa=sa+da*(1-sa);
        for(let c=0;c<3;c++){
          const premul=layer.data[si+c]*sa+out[di+c]*da*(1-sa);
          out[di+c]=oa?Math.round(premul/oa):0;
        }
        out[di+3]=Math.round(oa*255);
      }
    }
    if(opacity!==1)for(let i=3;i<out.length;i+=4)out[i]=Math.round(out[i]*opacity);
    return out;
  }
  function hasNonUnitGroupOpacity(layer){
    if(!layer||!Array.isArray(layer.children)||layer.children.length===0)return false;
    const rawOpacity=layer.opacity===undefined?1:Number(layer.opacity);
    const opacity=rawOpacity<=1?rawOpacity:rawOpacity/255;
    return !Number.isFinite(opacity)||opacity<0||opacity>1||opacity!==1;
  }
  const api={hasOverlappingAlpha,compositeIsolatedGroup,hasNonUnitGroupOpacity};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.SAGroupComposition=api;
})(typeof globalThis!=='undefined'?globalThis:this);
