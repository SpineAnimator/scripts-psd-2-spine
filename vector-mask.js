(function(root){
  'use strict';
  function maskContainsAlpha(sourceData,maskData,width,height,tolerance=24){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)
      throw new TypeError('Vector mask dimensions must be positive integers');
    const length=width*height*4;
    if(!Number.isInteger(tolerance)||tolerance<0||tolerance>255)throw new RangeError('Vector mask alpha tolerance must be in 0..255');
    if(!sourceData||!maskData||sourceData.length!==length||maskData.length!==length)
      throw new TypeError('Vector mask source and mask buffers must be valid RGBA arrays');
    // Path2D edge coverage may differ slightly; bound both per-pixel and aggregate alpha loss.
    let totalAlpha=0,lostAlpha=0;
    for(let p=3;p<length;p+=4){
      const source=sourceData[p],masked=maskData[p];
      if(source>0&&masked===0)return false;
      const loss=Math.max(0,source-masked);
      if(loss>tolerance)return false;
      totalAlpha+=source;lostAlpha+=loss;
    }
    return totalAlpha===0||lostAlpha/totalAlpha<=0.001;
  }
  const api={maskContainsAlpha};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.SAVectorMask=api;
})(typeof globalThis!=='undefined'?globalThis:this);