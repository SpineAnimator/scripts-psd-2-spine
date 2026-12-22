(function(root){
  'use strict';
  const SUPPORTED=new Set(['gradientOverlay','solidFill','dropShadow','innerShadow','bevel']);
  function finite(value,fallback){if(value===null||value===undefined||value==='')return fallback;let number;try{number=Number(value);}catch(_){return fallback;}return Number.isFinite(number)?number:fallback;}
  function clamp(value,min=0,max=1){return Math.max(min,Math.min(max,value));}
  function active(effect){return effect&&effect.enabled===true;}
  function stopValue(stops,t,valueKey,defaultValue){
    if(!Array.isArray(stops)||!stops.length)return defaultValue;
    const sorted=stops.slice().sort((a,b)=>a.location-b.location);
    if(t<=sorted[0].location)return finite(sorted[0][valueKey],defaultValue);
    if(t>=sorted[sorted.length-1].location)return finite(sorted[sorted.length-1][valueKey],defaultValue);
    for(let i=0;i<sorted.length-1;i++){
      const a=sorted[i],b=sorted[i+1];
      if(t<a.location||t>b.location)continue;
      const span=b.location-a.location;
      if(span<=0)return finite(b[valueKey],defaultValue);
      let u=clamp((t-a.location)/span);
      const midpoint=finite(a.midpoint,0.5);
      if(midpoint<=0||midpoint>=1)throw new Error('Gradient stop midpoint must be between 0 and 1');
      if(midpoint!==0.5)u=Math.pow(u,Math.log(0.5)/Math.log(midpoint));
      return finite(a[valueKey],defaultValue)+(finite(b[valueKey],defaultValue)-finite(a[valueKey],defaultValue))*u;
    }
    return defaultValue;
  }
  function colorAt(stops,t){
    const sorted=(Array.isArray(stops)?stops:[]).slice().sort((a,b)=>a.location-b.location);
    if(!sorted.length)throw new Error('Solid gradient requires color stops');
    if(t<=sorted[0].location)return sorted[0].color;
    if(t>=sorted[sorted.length-1].location)return sorted[sorted.length-1].color;
    for(let i=0;i<sorted.length-1;i++){
      const a=sorted[i],b=sorted[i+1];
      if(t<a.location||t>b.location)continue;
      const span=b.location-a.location;
      let u=span>0?clamp((t-a.location)/span):1;
      const midpoint=finite(a.midpoint,0.5);
      if(midpoint<=0||midpoint>=1)throw new Error('Gradient stop midpoint must be between 0 and 1');
      if(midpoint!==0.5)u=Math.pow(u,Math.log(0.5)/Math.log(midpoint));
      return {r:a.color.r+(b.color.r-a.color.r)*u,g:a.color.g+(b.color.g-a.color.g)*u,b:a.color.b+(b.color.b-a.color.b)*u};
    }
    return sorted[sorted.length-1].color;
  }
  function gradientPosition(x,y,width,height,effect){
    const angle=finite(effect.angle,NaN);
    const scale=finite(effect.scale,100)/100;
    if(!Number.isFinite(angle)||!(scale>0))throw new Error('Linear gradient angle and positive scale are required');
    const rad=angle*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad);
    const extent=Math.abs(dx)*Math.max(0,width-1)/2+Math.abs(dy)*Math.max(0,height-1)/2;
    if(extent===0)return 0.5;
    const offset=effect.offset||{x:0,y:0};
    const ox=finite(offset.x,0)*width,oy=finite(offset.y,0)*height;
    let t=0.5+(((x-(width-1)/2-ox)*dx)+((y-(height-1)/2-oy)*dy))/(2*extent*scale);
    if(effect.reverse===true)t=1-t;
    return clamp(t);
  }
  function applyOverlay(data,width,height,effect,kind){
    const opacity=clamp(finite(effect.opacity,1));
    const invalid=[];
    if(effect.blendMode&&effect.blendMode!=='normal')invalid.push('blendMode='+effect.blendMode);
    if(kind==='solidFill'){
      if(invalid.length)throw new Error(invalid.join('; '));
      const c=effect.color;
      if(!c||![c.r,c.g,c.b].every(Number.isFinite))throw new Error('solidFill requires RGB color');
      for(let p=0;p<data.length;p+=4){
        const a=opacity;
        if(a===0||data[p+3]===0)continue;
        data[p]=Math.round(c.r*a+data[p]*(1-a));
        data[p+1]=Math.round(c.g*a+data[p+1]*(1-a));
        data[p+2]=Math.round(c.b*a+data[p+2]*(1-a));
      }
      return;
    }
    if(effect.type!=='linear')invalid.push('type='+(effect.type||'missing'));
    const gradient=effect.gradient;
    if(!gradient||gradient.type!=='solid')invalid.push('gradient type='+(gradient?.type||'missing'));
    if(invalid.length)throw new Error(invalid.join('; '));
    const colors=gradient.colorStops||[];
    if(!colors.length||colors.some(s=>!s.color||![s.color.r,s.color.g,s.color.b].every(Number.isFinite)))throw new Error('invalid color stops');
    const alphas=gradient.opacityStops||[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const p=(y*width+x)*4,baseAlpha=data[p+3]/255;
      if(baseAlpha===0)continue;
      const t=gradientPosition(x,y,width,height,effect),c=colorAt(colors,t);
      const a=opacity*clamp(stopValue(alphas,t,'opacity',1));
      data[p]=Math.round(c.r*a+data[p]*(1-a));
      data[p+1]=Math.round(c.g*a+data[p+1]*(1-a));
      data[p+2]=Math.round(c.b*a+data[p+2]*(1-a));
    }
  }
  function boxBlurAlpha(source,width,height,radius){
    if(radius<=0)return source;
    const temp=new Float32Array(source.length),out=new Float32Array(source.length);
    const kernel=radius*2+1;
    for(let y=0;y<height;y++){
      let sum=0;
      for(let k=-radius;k<=radius;k++)if(k>=0&&k<width)sum+=source[y*width+k];
      for(let x=0;x<width;x++){
        temp[y*width+x]=sum/kernel;
        const remove=x-radius,add=x+radius+1;
        if(remove>=0)sum-=source[y*width+remove];
        if(add<width)sum+=source[y*width+add];
      }
    }
    for(let x=0;x<width;x++){
      let sum=0;
      for(let k=-radius;k<=radius;k++)if(k>=0&&k<height)sum+=temp[k*width+x];
      for(let y=0;y<height;y++){
        out[y*width+x]=sum/kernel;
        const remove=y-radius,add=y+radius+1;
        if(remove>=0)sum-=temp[remove*width+x];
        if(add<height)sum+=temp[add*width+x];
      }
    }
    return out;
  }
  function dilateAlpha(source,width,height,radius){
    if(radius<=0)return source;
    const whole=Math.floor(radius),fraction=radius-whole;
    function pass(input,w,h,horizontal){
      const output=new Float32Array(input.length),lineLength=horizontal?w:h,lineCount=horizontal?h:w;
      for(let line=0;line<lineCount;line++){
        const deque=new Int32Array(lineLength+1);let head=0,tail=0,right=-1;
        const at=i=>horizontal?line*w+i:i*w+line;
        for(let i=0;i<lineLength;i++){
          const left=i-whole,rightBound=i+whole;
          while(right<rightBound&&right+1<lineLength){
            right++;
            const value=input[at(right)];
            while(tail>head&&input[at(deque[tail-1])]<=value)tail--;
            deque[tail++]=right;
          }
          while(head<tail&&deque[head]<left)head++;
          let value=tail>head?input[at(deque[head])]:0;
          if(fraction>0){
            if(left-1>=0)value=Math.max(value,input[at(left-1)]*fraction);
            if(rightBound+1<lineLength)value=Math.max(value,input[at(rightBound+1)]*fraction);
          }
          output[at(i)]=value;
        }
      }
      return output;
    }
    return pass(pass(source,width,height,true),width,height,false);
  }
  function erodeAlpha(source,width,height,radius){
    if(radius<=0)return source;
    const inverse=new Float32Array(source.length);
    for(let i=0;i<source.length;i++)inverse[i]=1-clamp(source[i]);
    const expanded=dilateAlpha(inverse,width,height,radius),out=new Float32Array(source.length);
    for(let i=0;i<source.length;i++)out[i]=1-clamp(expanded[i]);
    return out;
  }
  function blurAlphaFractional(source,width,height,radius){
    if(radius<=0)return source;
    const low=Math.floor(radius),high=Math.ceil(radius);
    const a=boxBlurAlpha(source,width,height,low);
    if(high===low)return a;
    const b=boxBlurAlpha(source,width,height,high),fraction=radius-low,out=new Float32Array(source.length);
    for(let i=0;i<source.length;i++)out[i]=a[i]*(1-fraction)+b[i]*fraction;
    return out;
  }
  function linearContour(effect){
    const curve=effect.contour?.curve;
    if(!Array.isArray(curve)||curve.length!==2||curve[0].x!==0||curve[0].y!==0||curve[1].x!==255||curve[1].y!==255)
      throw new Error('only a linear Photoshop contour is supported');
  }
  function effectColor(value,label){
    const color={r:finite(value?.r,NaN),g:finite(value?.g,NaN),b:finite(value?.b,NaN)};
    if(![color.r,color.g,color.b].every(Number.isFinite)||[color.r,color.g,color.b].some(v=>v<0||v>255))
      throw new Error(label+' requires RGB color in 0..255');
    return color;
  }
  function opacityValue(value,label){
    let opacity=finite(value,NaN);
    if(opacity>1)opacity/=255;
    if(!Number.isFinite(opacity)||opacity<0||opacity>1)throw new Error(label+' opacity must be in 0..1');
    return opacity;
  }
  function shiftAlpha(source,width,height,dx,dy){
    const out=new Float32Array(source.length),sx=Math.round(dx),sy=Math.round(dy);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const tx=x+sx,ty=y+sy;
      if(tx<0||ty<0||tx>=width||ty>=height)continue;
      out[ty*width+tx]=source[y*width+x];
    }
    return out;
  }
  function rasterizeInnerShadow(data,width,height,effect,resolutionScale=1,globalAngle=0){
    if(effect.blendMode&&effect.blendMode!=='normal')throw new Error('blendMode='+effect.blendMode);
    if(finite(effect.noise,0)!==0)throw new Error('innerShadow noise is not supported');
    linearContour(effect);
    const size=measure(effect.size,resolutionScale).value,distance=measure(effect.distance,resolutionScale).value;
    const choke=finite(effect.choke?.value??effect.choke,0),angle=finite(effect.useGlobalLight?globalAngle:effect.angle,NaN);
    const opacity=opacityValue(effect.opacity,'innerShadow'),color=effectColor(effect.color,'innerShadow');
    if(!Number.isFinite(size)||size<0||size>128||!Number.isFinite(distance)||distance<0||distance>4096||
       !Number.isFinite(choke)||choke<0||choke>100||!Number.isFinite(angle))
      throw new Error('innerShadow requires valid size, distance, angle and choke');
    const alpha=new Float32Array(width*height);
    for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3]/255;
    const spread=size*choke/100,blur=Math.max(0,size-spread);
    const eroded=erodeAlpha(alpha,width,height,spread),rad=angle*Math.PI/180;
    const shifted=shiftAlpha(eroded,width,height,-Math.cos(rad)*distance,Math.sin(rad)*distance);
    const blurred=blurAlphaFractional(shifted,width,height,blur);
    for(let i=0;i<alpha.length;i++){
      const amount=clamp(alpha[i]*(1-clamp(blurred[i]))*opacity);
      if(amount<=0)continue;
      const p=i*4;
      data[p]=Math.round(color.r*amount+data[p]*(1-amount));
      data[p+1]=Math.round(color.g*amount+data[p+1]*(1-amount));
      data[p+2]=Math.round(color.b*amount+data[p+2]*(1-amount));
    }
  }
  function blendBevelChannel(base,color,mode){
    if(mode==='screen')return 255-(255-base)*(255-color)/255;
    if(mode==='multiply')return base*color/255;
    throw new Error('unsupported bevel blend mode '+mode);
  }
  function rasterizeBevel(data,width,height,effect,resolutionScale=1,globalAngle=0){
    if(effect.style!=='inner bevel')throw new Error('unsupported bevel style '+String(effect.style||'missing'));
    if(effect.technique!=='smooth')throw new Error('unsupported bevel technique '+String(effect.technique||'missing'));
    if(effect.direction!=='up'&&effect.direction!=='down')throw new Error('unsupported bevel direction '+String(effect.direction||'missing'));
    if(effect.useShape===true||effect.useTexture===true)throw new Error('bevel shape/texture sources are not supported');
    if(effect.antialiasGloss===true)throw new Error('bevel gloss antialiasing is not supported');
    linearContour(effect);
    const size=measure(effect.size,resolutionScale).value,soften=measure(effect.soften||0,resolutionScale).value;
    const angle=finite(effect.useGlobalLight?globalAngle:effect.angle,NaN),altitude=finite(effect.altitude,NaN);
    const strength=finite(effect.strength,NaN)/100;
    const highlightOpacity=opacityValue(effect.highlightOpacity,'bevel highlight'),shadowOpacity=opacityValue(effect.shadowOpacity,'bevel shadow');
    const highlight=effectColor(effect.highlightColor,'bevel highlight'),shadow=effectColor(effect.shadowColor,'bevel shadow');
    const highlightMode=effect.highlightBlendMode||'screen',shadowMode=effect.shadowBlendMode||'multiply';
    if(!Number.isFinite(size)||size<0||size>128||!Number.isFinite(soften)||soften<0||soften>128||
       !Number.isFinite(angle)||!Number.isFinite(altitude)||altitude<0||altitude>90||!Number.isFinite(strength)||strength<0||strength>1)
      throw new Error('bevel requires valid size, soften, light angle, altitude and strength');
    if(!['screen','multiply'].includes(highlightMode)||!['screen','multiply'].includes(shadowMode))
      throw new Error('unsupported bevel blend mode');
    const alpha=new Float32Array(width*height);
    for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3]/255;
    const edgeBase=erodeAlpha(alpha,width,height,size),heightMap=blurAlphaFractional(alpha,width,height,Math.max(0,size/2+soften));
    const rad=angle*Math.PI/180,alt=altitude*Math.PI/180,lx=Math.cos(rad)*Math.cos(alt),ly=Math.sin(rad)*Math.cos(alt);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=y*width+x,p=i*4;
      if(alpha[i]<=0)continue;
      const edge=clamp(alpha[i]-edgeBase[i]);
      if(edge<=0)continue;
      const gx=(heightMap[y*width+Math.min(width-1,x+1)]-heightMap[y*width+Math.max(0,x-1)])*0.5;
      const gy=(heightMap[Math.min(height-1,y+1)*width+x]-heightMap[Math.max(0,y-1)*width+x])*0.5;
      let light=(-gx*lx-gy*ly);
      if(effect.direction==='down')light=-light;
      light=clamp(Math.abs(light),0,1)*(light>=0?1:-1);
      const amount=clamp(edge*strength*Math.abs(light));
      if(amount<=0)continue;
      const color=light>=0?highlight:shadow,mode=light>=0?highlightMode:shadowMode;
      const opacity=amount*(light>=0?highlightOpacity:shadowOpacity);
      data[p]=Math.round(data[p]+(blendBevelChannel(data[p],color.r,mode)-data[p])*opacity);
      data[p+1]=Math.round(data[p+1]+(blendBevelChannel(data[p+1],color.g,mode)-data[p+1])*opacity);
      data[p+2]=Math.round(data[p+2]+(blendBevelChannel(data[p+2],color.b,mode)-data[p+2])*opacity);
    }
  }
  function measure(effectValue,resolutionScale){
    const object=effectValue&&typeof effectValue==='object'&&Object.prototype.hasOwnProperty.call(effectValue,'value');
    const raw=object?effectValue.value:effectValue;
    const value=finite(raw,NaN);
    const unit=object?String(effectValue.units||'').toLowerCase():'';
    const unitless=!(object&&unit.includes('pixel'));
    return {value:unitless?value*resolutionScale:value,unitless};
  }
  function rasterizeDropShadow(data,width,height,effect,resolutionScale=1,effectScalePresent=false,globalAngle=0){
    if(effect.blendMode&&effect.blendMode!=='normal')throw new Error('blendMode='+effect.blendMode);
    resolutionScale=finite(resolutionScale,1);
    const sizeMeasure=measure(effect.size,resolutionScale);
    const distanceMeasure=measure(effect.distance,resolutionScale);
    const size=sizeMeasure.value,distance=distanceMeasure.value;
    const angle=finite(effect.useGlobalLight?globalAngle:effect.angle,NaN);
    let opacity=finite(effect.opacity,1);
    if(opacity>1)opacity/=255;
    const chokeValue=effect.choke&&typeof effect.choke==='object'&&Object.prototype.hasOwnProperty.call(effect.choke,'value')
      ? effect.choke.value : effect.choke;
    const choke=finite(chokeValue,0);
    if(!Number.isFinite(size)||size<0||size>128||!Number.isFinite(distance)||distance<0||distance>4096||
       !Number.isFinite(angle)||!Number.isFinite(choke)||choke<0||choke>100||!Number.isFinite(opacity)||opacity<0||opacity>1||
       !Number.isFinite(resolutionScale)||resolutionScale<=0||resolutionScale>100)
      throw new Error('dropShadow requires valid size, distance, angle, choke and opacity');
    const rawColor=effect.color||{r:0,g:0,b:0};
    const color={r:finite(rawColor.r,NaN),g:finite(rawColor.g,NaN),b:finite(rawColor.b,NaN)};
    if(![color.r,color.g,color.b].every(Number.isFinite)||[color.r,color.g,color.b].some(v=>v<0||v>255))
      throw new Error('dropShadow requires an RGB color in 0..255');
    const spreadRadius=size*choke/100,blurRadius=Math.max(0,size-spreadRadius);
    const rad=angle*Math.PI/180,dx=-Math.cos(rad)*distance,dy=Math.sin(rad)*distance;
    const shiftX=Math.round(dx),shiftY=Math.round(dy);
    const padding=Math.ceil(size+distance+2+(effectScalePresent?1:0));
    const padLeft=padding,padRight=padding,padTop=padding,padBottom=padding;
    const outWidth=width+padLeft+padRight,outHeight=height+padTop+padBottom;
    if(outWidth*outHeight>64*1024*1024)throw new Error('dropShadow expanded canvas exceeds the pixel limit');
    const mask=new Float32Array(outWidth*outHeight);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const alpha=data[(y*width+x)*4+3]/255;
      if(alpha<=0)continue;
      const tx=x+padLeft+shiftX,ty=y+padTop+shiftY;
      if(tx<0||ty<0||tx>=outWidth||ty>=outHeight)continue;
      const index=ty*outWidth+tx;
      mask[index]=Math.max(mask[index],alpha);
    }
    const spread=dilateAlpha(mask,outWidth,outHeight,spreadRadius);
    const blurred=boxBlurAlpha(spread,outWidth,outHeight,Math.floor(blurRadius));
    const output=new Uint8ClampedArray(outWidth*outHeight*4);
    for(let i=0;i<blurred.length;i++){
      const alpha=clamp(blurred[i]*opacity);
      if(alpha<=0)continue;
      const p=i*4;
      output[p]=Math.round(color.r);output[p+1]=Math.round(color.g);output[p+2]=Math.round(color.b);
      output[p+3]=Math.round(alpha*255);
    }
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const src=(y*width+x)*4,dst=((y+padTop)*outWidth+x+padLeft)*4;
      const sourceAlpha=data[src+3]/255;
      if(sourceAlpha<=0)continue;
      const destAlpha=output[dst+3]/255,combined=sourceAlpha+destAlpha*(1-sourceAlpha);
      output[dst]=Math.round((data[src]*sourceAlpha+output[dst]*destAlpha*(1-sourceAlpha))/combined);
      output[dst+1]=Math.round((data[src+1]*sourceAlpha+output[dst+1]*destAlpha*(1-sourceAlpha))/combined);
      output[dst+2]=Math.round((data[src+2]*sourceAlpha+output[dst+2]*destAlpha*(1-sourceAlpha))/combined);
      output[dst+3]=Math.round(combined*255);
    }
    return {data:output,width:outWidth,height:outHeight,offset:{x:-padLeft,y:-padTop}};
  }
  function applyLayerOpacity(data,width,height,opacity){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
       !data||data.length!==width*height*4)throw new TypeError('Layer opacity pixel buffer dimensions are invalid');
    if(!Number.isInteger(opacity)||opacity<0||opacity>255)throw new RangeError('Layer opacity must be in 0..255');
    const output=new Uint8ClampedArray(data);
    for(let p=3;p<output.length;p+=4)output[p]=Math.round(output[p]*opacity/255);
    return output;
  }
  function rasterizeLayerEffects(input){
    const {width,height,effects}=input||{};
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||!input.data||input.data.length!==width*height*4)
      throw new TypeError('Layer pixel buffer dimensions are invalid');
    let data=new Uint8ClampedArray(input.data),outputWidth=width,outputHeight=height;
    const applied=[],unsupported=[],shadows=[],innerShadows=[],bevels=[],overlays=[];
    let offset={x:0,y:0};
    if(!effects||effects.disabled===true)return {data,width:outputWidth,height:outputHeight,offset,applied,unsupported};
    for(const key of Object.keys(effects)){
      if(key==='disabled'||key==='scale')continue;
      const raw=effects[key],items=Array.isArray(raw)?raw:[raw];
      for(let i=0;i<items.length;i++){
        const effect=items[i];
        if(!active(effect))continue;
        const item={effect,key,label:key+(Array.isArray(raw)?'['+i+']':'')};
        if(!SUPPORTED.has(key)){unsupported.push(item.label);continue;}
        if(key==='dropShadow'){shadows.push(item);continue;}
        if(key==='innerShadow'){innerShadows.push(item);continue;}
        if(key==='bevel'){bevels.push(item);continue;}
        overlays.push({...item,key});
      }
    }
    const applyQueue=(items,apply)=>{for(const item of items){try{
      apply(item.effect,item.key);
      if(!applied.includes(item.key))applied.push(item.key);
    }catch(error){unsupported.push(item.label+': '+String(error.message||error));}}};
    // Photoshop renders fill overlays first, then bevel, then inner shadows.
    applyQueue(overlays,(effect,key)=>applyOverlay(data,outputWidth,outputHeight,effect,key));
    applyQueue(bevels,effect=>rasterizeBevel(data,outputWidth,outputHeight,effect,finite(input.resolutionScale,1),finite(input.globalAngle,0)));
    applyQueue(innerShadows,effect=>rasterizeInnerShadow(data,outputWidth,outputHeight,effect,finite(input.resolutionScale,1),finite(input.globalAngle,0)));
    for(const item of shadows){
      try{
        const result=rasterizeDropShadow(data,outputWidth,outputHeight,item.effect,finite(input.resolutionScale,1),Number.isFinite(Number(effects.scale)),finite(input.globalAngle,0));
        data=result.data;outputWidth=result.width;outputHeight=result.height;
        offset={x:offset.x+result.offset.x,y:offset.y+result.offset.y};
        if(!applied.includes('dropShadow'))applied.push('dropShadow');
      }catch(error){unsupported.push(item.label+': '+String(error.message||error));}
    }
    return {data,width:outputWidth,height:outputHeight,offset,applied,unsupported};
  }
  const api={rasterizeLayerEffects,applyLayerOpacity};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.SpineLayerEffects=api;
})(typeof globalThis!=='undefined'?globalThis:this);