(function(root){
  'use strict';

  const DEFAULT_MAX_BYTES = 180 * 1024 * 1024;
  const DEFAULT_TIMEOUT_MS = 45000;
  const BLOCKED_SUFFIXES = ['.localhost','.local','.internal','.lan','.home','.test'];

  function fail(message){ throw new Error('PSD URL import: ' + message); }

  function validateRemotePsdUrl(value){
    if(typeof value !== 'string' || !value.trim() || value.length > 2048){
      fail('enter a valid direct HTTPS file URL');
    }
    let url;
    try{ url = new URL(value.trim()); }
    catch(_){ fail('the URL is invalid'); }
    if(url.protocol !== 'https:') fail('only HTTPS links are allowed');
    if(url.username || url.password) fail('URLs containing credentials are not allowed');
    if(url.port && url.port !== '443') fail('only the standard HTTPS port is allowed');
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
    if(!host || host === 'localhost' || host.endsWith('.localhost') ||
       BLOCKED_SUFFIXES.some(suffix => host.endsWith(suffix)) ||
       /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':')){
      fail('local, private and IP-literal hosts are not allowed');
    }
    if(!/^[a-z0-9.-]+$/.test(host) || host.startsWith('.') || host.endsWith('.') || host.includes('..')){
      fail('the hostname is invalid');
    }
    url.hash = '';
    return url;
  }

  function sourceFileName(responseUrl, headers, version){
    let name = '';
    const disposition = headers && headers.get ? headers.get('content-disposition') || '' : '';
    const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    const quoted = disposition.match(/filename\s*=\s*"?([^";]+)"?/i);
    try{
      if(encoded) name = decodeURIComponent(encoded[1].trim());
      else if(quoted) name = quoted[1].trim();
    }catch(_){ name = ''; }
    if(!name){
      try{
        const path = new URL(responseUrl).pathname.split('/').pop() || '';
        name = decodeURIComponent(path);
      }catch(_){ name = ''; }
    }
    name = String(name).replace(/[\\/\0-\x1f\x7f]/g,'_').replace(/^\.+/,'').slice(0,160);
    if(!/\.(psd|psb)$/i.test(name)) name = 'remote-source.' + (version === 2 ? 'psb' : 'psd');
    return name;
  }

  function validateSignature(bytes){
    if(!bytes || bytes.byteLength < 6 ||
       bytes[0] !== 0x38 || bytes[1] !== 0x42 || bytes[2] !== 0x50 || bytes[3] !== 0x53 ||
       bytes[4] !== 0 || ![1,2].includes(bytes[5])){
      fail('the response does not contain a valid PSD or PSB signature');
    }
    return bytes[5];
  }

  async function loadRemotePsd(value, options = {}){
    const requestedUrl = validateRemotePsdUrl(value);
    const fetchImpl = options.fetchImpl || root.fetch;
    const FileImpl = options.FileImpl || root.File;
    const maxBytes = Number.isSafeInteger(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes : DEFAULT_MAX_BYTES;
    const timeoutMs = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if(typeof fetchImpl !== 'function') fail('browser fetch is unavailable');
    if(typeof FileImpl !== 'function') fail('browser File support is unavailable');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try{
      let response;
      try{
        response = await fetchImpl(requestedUrl.href,{
          method:'GET',
          mode:'cors',
          credentials:'omit',
          redirect:'follow',
          referrerPolicy:'no-referrer',
          cache:'no-store',
          headers:{Accept:'application/octet-stream'},
          signal:controller.signal
        });
      }catch(error){
        if(error && error.name === 'AbortError') fail('download timed out');
        fail('the browser could not read this link. The host must allow CORS access to the file');
      }
      if(!response || !response.ok) fail('the file server returned HTTP ' + (response ? response.status : 'unknown'));
      if(response.type === 'opaque') fail('the file server does not allow cross-origin browser access (CORS)');
      const finalUrl = validateRemotePsdUrl(response.url || requestedUrl.href);
      const headerLength = response.headers && response.headers.get
        ? Number(response.headers.get('content-length')) : NaN;
      if(Number.isFinite(headerLength) && headerLength > maxBytes){
        fail('the PSD exceeds the ' + maxBytes + ' byte limit');
      }

      const chunks = [];
      let total = 0;
      if(response.body && typeof response.body.getReader === 'function'){
        const reader = response.body.getReader();
        try{
          while(true){
            const part = await reader.read();
            if(part.done) break;
            const chunk = part.value instanceof Uint8Array ? part.value : new Uint8Array(part.value);
            total += chunk.byteLength;
            if(total > maxBytes){
              try{ await reader.cancel(); }catch(_){}
              fail('the PSD exceeds the ' + maxBytes + ' byte limit');
            }
            chunks.push(chunk);
          }
        }finally{
          try{ reader.releaseLock(); }catch(_){}
        }
      }else{
        const buffer = await response.arrayBuffer();
        total = buffer.byteLength;
        if(total > maxBytes) fail('the PSD exceeds the ' + maxBytes + ' byte limit');
        chunks.push(new Uint8Array(buffer));
      }
      if(total < 8) fail('the downloaded file is empty or truncated');
      const bytes = new Uint8Array(total);
      let offset = 0;
      for(const chunk of chunks){ bytes.set(chunk,offset); offset += chunk.byteLength; }
      const version = validateSignature(bytes);
      const fileName = sourceFileName(finalUrl.href,response.headers,version);
      return new FileImpl([bytes],fileName,{
        type:'application/octet-stream',
        lastModified:Date.now()
      });
    }finally{
      clearTimeout(timer);
    }
  }

  const api = Object.freeze({validateRemotePsdUrl,loadRemotePsd});
  if(typeof module === 'object' && module.exports) module.exports = api;
  root.SASourceUrl = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
