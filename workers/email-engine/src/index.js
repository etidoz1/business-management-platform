let cachedKeys = null, keysFetchedAt = 0;
const PROJECT='business-management-plat-bc26e';
const ISSUER='https://securetoken.google.com/'+PROJECT;
const KEY_URL='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const cors=origin=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin'});
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8',...headers}});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function weeklyKey(email){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email.toLowerCase()));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function isoWeekKey(date=new Date()){const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()));d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));const year=d.getUTCFullYear(),yearStart=new Date(Date.UTC(year,0,1));const week=Math.ceil((((d-yearStart)/86400000)+1)/7);return year+'-W'+String(week).padStart(2,'0');}
async function tokenFor(email,secret){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(email.toLowerCase())));}
function fromB64Url(s){const p=s.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(p+'='.repeat((4-p.length%4)%4)),c=>c.charCodeAt(0));}
async function googleKeys(){
 if(cachedKeys&&Date.now()-keysFetchedAt<3600000)return cachedKeys;
 const r=await fetch(KEY_URL);if(!r.ok)throw Error('Could not verify Firebase sign-in.');cachedKeys=await r.json();keysFetchedAt=Date.now();return cachedKeys;
}
async function robotsAllows(pageUrl){
 try{
  const u=new URL(pageUrl),r=await fetch(u.origin+'/robots.txt',{headers:{'User-Agent':'BizPilotBusinessDirectoryBot/1.0'}});
  if(!r.ok)return true;
  const lines=(await r.text()).split(/\r?\n/);let active=false;const blocked=[];
  for(const raw of lines){const line=raw.split('#')[0].trim();if(!line)continue;const m=line.match(/^user-agent:\s*(.+)$/i);if(m){active=m[1].trim()==='*';continue;}if(active){const d=line.match(/^disallow:\s*(.*)$/i);if(d&&d[1])blocked.push(d[1].trim());}}
  return !blocked.some(path=>u.pathname.startsWith(path));
 }catch{return false;}
}
async function discoverBusinesses(payload,env){
 if(!env.TAVILY_API_KEY)throw Error('Set the TAVILY_API_KEY Worker secret to enable public business discovery.');
 const query=String(payload.query||'').trim(),country=String(payload.country||'').trim(),industry=String(payload.industry||'').trim(),model=String(payload.operatingModel||'').trim();
 if(query.length<3)throw Error('Enter a business type or search phrase.');
 const searchQuery=[query,industry,country,model,'official business contact email'].filter(Boolean).join(' ');
 const response=await fetch('https://api.tavily.com/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:env.TAVILY_API_KEY,query:searchQuery,search_depth:'basic',max_results:20,include_answer:false})});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.message||'Business search provider failed.');
 const found=new Map();
 for(const item of (result.results||[]).slice(0,20)){
  let page;try{page=new URL(item.url);}catch{continue;}
  if(!['http:','https:'].includes(page.protocol)||!(await robotsAllows(page.href)))continue;
  try{
   const res=await fetch(page.href,{headers:{'User-Agent':'BizPilotBusinessDirectoryBot/1.0 (public business contact discovery)'},redirect:'follow'});
   const type=res.headers.get('content-type')||'';const length=Number(res.headers.get('content-length')||0);
   if(!res.ok||!type.includes('text/html')||(length&&length>1800000))continue;
   const html=(await res.text()).slice(0,1800000);
   const matches=html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
   const host=new URL(res.url||page.href).hostname.replace(/^www\./,'');
   for(const raw of matches){
    const email=raw.toLowerCase().replace(/[.,;:]+$/,'');
    const local=email.split('@')[0],domain=email.split('@')[1];
    if(!/^(info|contact|hello|sales|enquiries|enquiry|business|office|support|admin|marketing|orders)$/.test(local))continue;
    if(['example.com','domain.com','email.com'].includes(domain))continue;
    if(!found.has(email))found.set(email,{business:item.title||host,email,website:page.origin,country,industry,sourceUrl:page.href,basis:'Public role-based business contact address found on a website that permits this crawl.'});
   }
  }catch{}
 }
 return Array.from(found.values()).slice(0,200);
}

async function allowedUid(request,env){
 const h=request.headers.get('Authorization')||'',token=h.startsWith('Bearer ')?h.slice(7):'';
 if(!token)throw Error('Sign in is required.');
 const parts=token.split('.');if(parts.length!==3)throw Error('Invalid Firebase session token.');
 const header=JSON.parse(new TextDecoder().decode(fromB64Url(parts[0]))),payload=JSON.parse(new TextDecoder().decode(fromB64Url(parts[1])));
 const key=(await googleKeys()).keys.find(k=>k.kid===header.kid);
 if(!key||header.alg!=='RS256')throw Error('Firebase token signing key is invalid.');
 const cryptoKey=await crypto.subtle.importKey('jwk',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',cryptoKey,fromB64Url(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 if(!valid||payload.iss!==ISSUER||payload.aud!==PROJECT||!payload.sub||payload.exp<=Math.floor(Date.now()/1000))throw Error('Firebase session token is invalid or expired.');
 const ids=String(env.ALLOWED_SENDER_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!ids.includes(payload.sub))throw Error('This account is not authorised to send platform campaigns.');
 const roleUrl='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/platformAccess/'+encodeURIComponent(payload.sub);
 const roleResponse=await fetch(roleUrl,{headers:{Authorization:'Bearer '+token}});
 if(!roleResponse.ok)throw Error('Could not verify the current BizPilot platform role.');
 const roleData=await roleResponse.json();
 const platformRole=roleData.fields?.role?.stringValue;
 if(platformRole!=='owner')throw Error('Only the BizPilot platform owner can approve and send platform campaigns.');
 return {uid:payload.sub,token};
}
async function claimWeeklyContact(uid,token,email,week){
 const hash=await weeklyKey(email),documentId=week+'_'+hash;
 const endpoint='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/users/'+encodeURIComponent(uid)+'/emailOutreach?documentId='+documentId;
 const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields:{week:{stringValue:week},emailHash:{stringValue:hash},status:{stringValue:'sending'},createdAt:{timestampValue:new Date().toISOString()}}})});
 if(response.status===409)return false;
 if(!response.ok)throw Error('Could not safely record the weekly recipient lock in Firestore. Publish the updated Firestore rules and retry.');
 return true;
}
async function releaseWeeklyContact(uid,token,email,week){
 const hash=await weeklyKey(email),documentId=week+'_'+hash;
 const endpoint='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/users/'+encodeURIComponent(uid)+'/emailOutreach/'+documentId;
 await fetch(endpoint,{method:'DELETE',headers:{Authorization:'Bearer '+token}});
}
async function markWeeklyContactSent(uid,token,email,week){
 const hash=await weeklyKey(email),documentId=week+'_'+hash;
 const endpoint='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/users/'+encodeURIComponent(uid)+'/emailOutreach/'+documentId+'?updateMask.fieldPaths=status&updateMask.fieldPaths=sentAt';
 await fetch(endpoint,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields:{status:{stringValue:'sent'},sentAt:{timestampValue:new Date().toISOString()}}})});
}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin')||'',appOrigin=env.APP_ORIGIN||'https://etidoz1.github.io',headers=cors(origin===appOrigin?origin:appOrigin);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 const url=new URL(request.url);
 if(request.method==='GET'&&url.pathname==='/unsubscribe'){
  const email=(url.searchParams.get('email')||'').trim().toLowerCase(),token=url.searchParams.get('token')||'';
  if(!email||!token||!env.OPTOUT_SECRET||!env.OPTOUTS)return new Response('Invalid unsubscribe link.',{status:400,headers});
  const expected=await tokenFor(email,env.OPTOUT_SECRET);
  if(expected!==token)return new Response('Invalid unsubscribe link.',{status:400,headers});
  await env.OPTOUTS.put(email,'1');
  return new Response('You have been unsubscribed from BizPilot marketing emails.',{status:200,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
 }
 if(request.method!=='POST'||!['/send-campaign','/discover'].includes(url.pathname))return json({error:'Not found'},404,headers);
 try{
  const sender=await allowedUid(request,env);
  if(url.pathname==='/discover'){
   const payload=await request.json();
   const candidates=await discoverBusinesses(payload,env);
   return json({candidates},200,headers);
  }
  if(!env.RESEND_API_KEY||!env.FROM_EMAIL||!env.OPTOUT_SECRET||!env.OPTOUTS)throw Error('Configure Resend, sender identity, opt-out secret and the OPTOUTS KV binding.');
  const p=await request.json(),subject=String(p.subject||'').trim(),body=String(p.body||'').trim(),recipients=Array.isArray(p.recipients)?p.recipients:[];
  if(!subject||!body||!recipients.length||recipients.length>20)throw Error('Provide a subject, message and 1–20 recipients.');
  let sent=0,failed=0,skipped=0;const results=[],week=isoWeekKey();
  for(const r of recipients){
   const email=String(r.email||'').trim().toLowerCase(),business=String(r.business||'business').trim(),source=String(r.sourceUrl||''),basis=String(r.basis||'');
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!source.startsWith('https://')||!basis){failed++;results.push({email,status:'skipped',reason:'Missing valid source URL or contact basis'});continue;}
   if(await env.OPTOUTS.get(email)){skipped++;results.push({email,status:'skipped',reason:'Previously unsubscribed'});continue;}
   const claimed=await claimWeeklyContact(sender.uid,sender.token,email,week);if(!claimed){skipped++;results.push({email,status:'skipped',reason:'Already contacted this week'});continue;}
   const token=await tokenFor(email,env.OPTOUT_SECRET),unsub=url.origin+'/unsubscribe?email='+encodeURIComponent(email)+'&token='+encodeURIComponent(token);
   const personalised=body.replaceAll('{{business}}',business);
   const html='<div style="font-family:Arial,sans-serif;line-height:1.6;white-space:pre-wrap">'+esc(personalised)+'</div><hr><p style="font:12px Arial;color:#667085">You are receiving this business introduction because your business contact address was published for business enquiries. <a href="'+esc(unsub)+'">Unsubscribe</a>.</p>';
   let delivered=false;
   try{
    const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.FROM_NAME?env.FROM_NAME+' <'+env.FROM_EMAIL+'>':env.FROM_EMAIL,to:[email],subject,html,headers:{'List-Unsubscribe':'<'+unsub+'>'}})});
    const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.message||'Resend returned '+res.status);
    delivered=true;sent++;await markWeeklyContactSent(sender.uid,sender.token,email,week).catch(()=>{});results.push({email,status:'sent',id:out.id||''});
   }catch(err){if(!delivered){await releaseWeeklyContact(sender.uid,sender.token,email,week).catch(()=>{});failed++;results.push({email,status:'failed',reason:err.message});}else{results.push({email,status:'sent',id:''});}}
   if(recipients.indexOf(r)<recipients.length-1)await new Promise(resolve=>setTimeout(resolve,500));
  }
  return json({sent,failed,skipped,week,results},200,headers);
 }catch(err){return json({error:err.message||'Campaign failed'},400,headers);}
}};
