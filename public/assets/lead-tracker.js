/* ATENVA first-party attribution. Device storage starts only after the site's consent signal. */
(()=>{
 const script=document.currentScript;if(!script)return;
 const token=script.dataset.atenvaLink,phone=String(script.dataset.atenvaPhone||'').replace(/\D/g,'');
 if(!/^[A-Za-z0-9_-]{32}$/.test(token||'')||!/^\d{10,15}$/.test(phone))return;
 const base=new URL(script.src).origin,key='atenva-origin:'+token;
 const fields=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid','gclid','wbraid','gbraid','msclkid','ctwa_clid','campaign_id','adset_id','ad_id'];
 const page=()=>location.origin+location.pathname;
 let params={},session=null,consented=false,loading=false,retention=90;
 const safeRef=()=>{try{const url=new URL(document.referrer);return url.origin+url.pathname;}catch{return '';}};
 const query=new URLSearchParams(location.search);for(const field of fields)if(query.get(field))params[field]=query.get(field).slice(0,500);
 params.landing_page=page();if(safeRef())params.referrer=safeRef();
 const originalLinks=new WeakMap();
 function matches(anchor){try{const url=new URL(originalLinks.get(anchor)||anchor.href);const target=String(url.hostname==='wa.me'?url.pathname:url.searchParams.get('phone')||'').replace(/\D/g,'');return ['wa.me','api.whatsapp.com','web.whatsapp.com'].includes(url.hostname)&&target===phone;}catch{return false;}}
 function mark(){for(const anchor of document.querySelectorAll('a[href]'))if(matches(anchor)){if(!originalLinks.has(anchor))originalLinks.set(anchor,anchor.href);const endpoint=new URL('/api/public/lead-tracking/'+token,base);for(const field of [...fields,'landing_page','referrer'])if(params[field])endpoint.searchParams.set(field,params[field]);endpoint.searchParams.set('landing',page());endpoint.searchParams.set('click_page',page());if(session)endpoint.searchParams.set('attribution_session',session.token);anchor.href=endpoint.href;}else if(consented&&session){try{const internal=new URL(anchor.href);if(internal.origin===location.origin&&!internal.hash&&['http:','https:'].includes(internal.protocol)){internal.searchParams.set('atv_session',session.token);anchor.href=internal.href;}}catch{}}}
 function storage(value){try{localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem(key,JSON.stringify(value));document.cookie=`atenva_session=${encodeURIComponent(value.session?.token||'')}; Max-Age=${Math.round(retention*86400)}; Path=/; SameSite=Lax${location.protocol==='https:'?'; Secure':''}`;}catch{/* The backend token still works when storage is unavailable. */}}
 function revoke(){const previous=session;consented=false;session=null;if(previous)void fetch(base+'/api/public/attribution-revoke/'+token,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:previous.token}),keepalive:true}).catch(()=>{});try{localStorage.removeItem(key);sessionStorage.removeItem(key);document.cookie='atenva_session=; Max-Age=0; Path=/; SameSite=Lax';}catch{}for(const anchor of document.querySelectorAll('a[href]')){try{const internal=new URL(anchor.href);if(internal.origin===location.origin&&internal.searchParams.has('atv_session')){internal.searchParams.delete('atv_session');anchor.href=internal.href;}}catch{}}mark();}
 async function authorize(signal){
  const grant=signal===true?{tracking:'granted'}:signal&&typeof signal==='object'?signal:{};
  if(grant.tracking!=='granted'){revoke();return;}if(loading)return;loading=true;consented=true;
  try{
   const config=await fetch(base+'/api/public/attribution-config/'+token,{credentials:'omit',mode:'cors'});if(!config.ok)throw Error();retention=(await config.json()).retention_days||90;
   let saved=null;try{saved=JSON.parse(localStorage.getItem(key)||sessionStorage.getItem(key)||'null');}catch{}
   if(saved&&saved.expires>Date.now()){
    const fresh=fields.some(field=>query.has(field));if(!fresh)params={...saved.params,click_page:page()};
   }
   for(const [cookie,field] of [['_fbc','fbc'],['_fbp','fbp']]){const value=document.cookie.split(';').map(part=>part.trim()).find(part=>part.startsWith(cookie+'='))?.slice(cookie.length+1);if(value)params[field]=decodeURIComponent(value).slice(0,500);}
   const visitor=saved?.visitor||crypto.randomUUID();const inherited=query.get('atv_session')||(!fields.some(field=>query.has(field))?saved?.session?.token:null);if(inherited)grant.session_token=inherited;
   const response=await fetch(base+'/api/public/attribution-sessions/'+token,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',mode:'cors',body:JSON.stringify({parameters:{...params,click_page:page(),client_id:visitor,session_id:crypto.randomUUID()},consent:grant})});
   if(!response.ok)throw Error();const created=await response.json();if(!consented){void fetch(base+'/api/public/attribution-revoke/'+token,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:created.token}),keepalive:true}).catch(()=>{});return;}session=created;storage({params,visitor,session,expires:Date.parse(created.expires_at)});mark();
  }catch{/* Preserve ordinary WhatsApp navigation if the attribution service is unavailable. */}finally{loading=false;}
 }
 mark();let scheduled=false;new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mark();});}).observe(document.documentElement,{childList:true,subtree:true});
 window.addEventListener('atenva:consent',event=>void authorize(event.detail));
 if(window.atenvaConsent===true||window.atenvaConsent?.tracking==='granted')void authorize(window.atenvaConsent);
})();
