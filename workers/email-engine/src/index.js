import { createRemoteJWKSet, jwtVerify } from 'https://esm.sh/jose@5.9.6';
const PROJECT='business-management-plat-bc26e';
const ISSUER='https://securetoken.google.com/'+PROJECT;
const KEYS=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const cors=origin=>({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin'});
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8',...headers}});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function tokenFor(email,secret){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(email.toLowerCase())));}
async function allowedUid(request,env){const h=request.headers.get('Authorization')||'',t=h.startsWith('Bearer ')?h.slice(7):'';if(!t)throw Error('Sign in is required.');const v=await jwtVerify(t,KEYS,{issuer:ISSUER,audience:PROJECT});const ids=String(env.ALLOWED_SENDER_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean);if(!v.payload.sub||!ids.includes(v.payload.sub))throw Error('This account is not authorised to send platform campaigns.');}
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
 if(request.method!=='POST'||url.pathname!=='/send-campaign')return json({error:'Not found'},404,headers);
 try{
  await allowedUid(request,env);
  if(!env.RESEND_API_KEY||!env.FROM_EMAIL||!env.OPTOUT_SECRET||!env.OPTOUTS)throw Error('Configure Resend, sender identity, opt-out secret and the OPTOUTS KV binding.');
  const p=await request.json(),subject=String(p.subject||'').trim(),body=String(p.body||'').trim(),recipients=Array.isArray(p.recipients)?p.recipients:[];
  if(!subject||!body||!recipients.length||recipients.length>20)throw Error('Provide a subject, message and 1–20 recipients.');
  let sent=0,failed=0;const results=[];
  for(const r of recipients){
   const email=String(r.email||'').trim().toLowerCase(),business=String(r.business||'business').trim(),source=String(r.sourceUrl||''),basis=String(r.basis||'');
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!source.startsWith('https://')||!basis){failed++;results.push({email,status:'skipped',reason:'Missing valid source URL or contact basis'});continue;}
   if(await env.OPTOUTS.get(email)){failed++;results.push({email,status:'skipped',reason:'Previously unsubscribed'});continue;}
   const token=await tokenFor(email,env.OPTOUT_SECRET),unsub=url.origin+'/unsubscribe?email='+encodeURIComponent(email)+'&token='+encodeURIComponent(token);
   const personalised=body.replaceAll('{{business}}',business);
   const html='<div style="font-family:Arial,sans-serif;line-height:1.6;white-space:pre-wrap">'+esc(personalised)+'</div><hr><p style="font:12px Arial;color:#667085">You are receiving this business introduction because your business contact address was published for business enquiries. <a href="'+esc(unsub)+'">Unsubscribe</a>.</p>';
   try{
    const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.FROM_NAME?env.FROM_NAME+' <'+env.FROM_EMAIL+'>':env.FROM_EMAIL,to:[email],subject,html,headers:{'List-Unsubscribe':'<'+unsub+'>'}})});
    const out=await res.json().catch(()=>({}));if(!res.ok)throw Error(out.message||'Resend returned '+res.status);
    sent++;results.push({email,status:'sent',id:out.id||''});
   }catch(err){failed++;results.push({email,status:'failed',reason:err.message});}
  }
  return json({sent,failed,results},200,headers);
 }catch(err){return json({error:err.message||'Campaign failed'},400,headers);}
}};
