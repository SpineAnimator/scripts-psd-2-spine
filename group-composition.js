(function(root){
  'use strict';
  function validateLayer(layer){
    if(!layer||!Number.isInteger(layer.width)||!Number.isInteger(layer.height)||layer.width<1||layer.height<1||
      !Number.isInteger(layer.x)||!Number.isInteger(layer.y)||!layer.data||layer.data.length!==layer.width*layer.height*4)
      throw new TypeError('Invalid RGBA layer geometry or pixel buffer.');
  }
  function hasOverlappingAlpha(layers){
    const occupied=new Set();
    for(const layer of layers){
      validateLayer(layer);
      for(let y=0;y<layer.height;y++)for(let x=0;x<layer.width;x++){
        const p=(y*layer.width+x)*4;
        if(layer.data[p+3]===0)continue;
        const key=(layer.y+y)+':'+(layer.x+x);
        if(occupied.has(key))return true;
        occupied.add(key);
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
        const sa=(layer.data[si+3]/255),da=out[di+3]/255;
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
  const api={hasOverlappingAlpha,compositeIsolatedGroup};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.SAGroupComposition=api;
})(typeof globalThis!=='undefined'?globalThis:this);
