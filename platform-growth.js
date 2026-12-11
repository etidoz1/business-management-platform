import { getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, collection, getDocs, deleteDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const auth=getAuth(getApp()), db=getFirestore(getApp());
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PROFILE_DRAFT='bizpilot_registration_profile_v1', WORKSPACE_KEY='bizpilot_workspace_v1';
let user=null, role='user', profiles=[], prospects=[], candidates=[], platformRoles=[], endpoint=localStorage.getItem('bizpilot_email_endpoint')||'';
function note(s){const t=$('#toast');if(!t)return;t.textContent=s;t.classList.add('show');clearTimeout(window.__growthToast);window.__growthToast=setTimeout(()=>t.classList.remove('show'),3200);}
function workspace(){try{return JSON.parse(localStorage.getItem(WORKSPACE_KEY)||'{}')}catch{return {}}}

function installRegistration(){
 const form=$('#authForm'); if(!form||$('#growthRegistrationFields'))return;
 const wrap=document.createElement('div');wrap.id='growthRegistrationFields';wrap.hidden=true;
 wrap.innerHTML='<div class="field"><label for="growthCountry">Country where your business operates *</label><input id="growthCountry" required placeholder="e.g. Nigeria"></div>'+
 '<div class="field"><label for="growthModel">Business operating model *</label><select id="growthModel" required><option value="">Choose one</option><option>Online</option><option>Offline</option><option>Both</option></select></div>'+
 '<div class="field"><label for="growthIndustry">Industry *</label><select id="growthIndustry" required><option value="">Choose an industry</option><option>Retail and wholesale</option><option>Food and agriculture</option><option>Technology and software</option><option>Professional services</option><option>Manufacturing</option><option>Construction and real estate</option><option>Transport and logistics</option><option>Hospitality and tourism</option><option>Health and wellness</option><option>Education</option><option>Finance and insurance</option><option>Creative and media</option><option>Other</option></select></div>'+
 '<div class="field"><label for="growthCity">City / state (optional)</label><input id="growthCity" placeholder="e.g. Lagos"></div>'+
 '<div class="field"><label for="growthWebsite">Business website (optional)</label><input id="growthWebsite" type="url" placeholder="https://example.com"></div>'+
 '<div class="field"><label for="growthReach">Customer reach *</label><select id="growthReach" required><option value="">Choose one</option><option>Local</option><option>National</option><option>International</option><option>Worldwide</option></select></div>'+
 '<p class="growth-form-note">You can update these details later.</p>';
 form.insertBefore(wrap,$('#authSubmit'));
 const syncVisibility=()=>{wrap.hidden=$('#authNameField')?.hidden!==false;wrap.querySelectorAll('input,select').forEach(el=>el.disabled=wrap.hidden);};syncVisibility();$('#authModeToggle')?.addEventListener('click',()=>setTimeout(syncVisibility,0));
 form.addEventListener('submit',()=>{if(wrap.hidden)return;localStorage.setItem(PROFILE_DRAFT,JSON.stringify({country:$('#growthCountry').value.trim(),operatingModel:$('#growthModel').value,industry:$('#growthIndustry').value,city:$('#growthCity').value.trim(),website:$('#growthWebsite').value.trim(),reach:$('#growthReach').value}));},true);
}

async function syncProfile(u){
 const ref=doc(db,'businessProfiles',u.uid), snap=await getDoc(ref);
 let draft={};try{draft=JSON.parse(localStorage.getItem(PROFILE_DRAFT)||'{}')}catch{}
 const w=workspace(), owner=w.owner||{};
 const base={uid:u.uid,contactEmail:u.email||'',ownerName:owner.fullName||u.displayName||'',businessName:w.businessName||'My business',country:owner.country||'Not specified',operatingModel:owner.businessType||'Not specified',industry:owner.industry||'Not specified',city:owner.businessAddress||'',website:owner.website||'',reach:owner.businessReach||'Not specified'};
 const data=snap.exists()?{uid:u.uid,contactEmail:u.email||'',ownerName:owner.fullName||u.displayName||'',businessName:w.businessName||'My business',updatedAt:serverTimestamp()}:{...base,...draft,createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
 if(Object.keys(draft).length){Object.assign(data,draft);localStorage.removeItem(PROFILE_DRAFT);}
 await setDoc(ref,data,{merge:true});
}

function addNav(){
 const nav=$('.nav-list');if(!nav)return;
 if(!$('[data-platform-view="profile"]')){
  const label=document.createElement('p');label.className='nav-label platform-nav-label';label.textContent='MY BUSINESS';nav.appendChild(label);
  const b=document.createElement('button');b.className='nav-item platform-nav-item';b.type='button';b.dataset.platformView='profile';b.innerHTML='<span>▧</span> Business profile';b.addEventListener('click',()=>openView('profile'));nav.appendChild(b);
 }
 if(!['owner','admin'].includes(role)||$('[data-platform-view="owner"]'))return;
 const label=document.createElement('p');label.className='nav-label platform-nav-label';label.textContent='PLATFORM';nav.appendChild(label);
 const items=[];if(role==='owner')items.push(['owner','♛','Owner dashboard']);items.push(['admin','▣','Admin dashboard']);if(role==='owner')items.push(['growth','✉','Growth & email']);items.forEach(x=>{
  const b=document.createElement('button');b.className='nav-item platform-nav-item';b.type='button';b.dataset.platformView=x[0];b.innerHTML='<span>'+x[1]+'</span> '+x[2];b.addEventListener('click',()=>openView(x[0]));nav.appendChild(b);
 });
}
function heading(title,html,sub,view){
 $('#pageCrumb').textContent=title;$('#pageTitle').innerHTML=html;$('#pageSubtitle').textContent=sub;$('#addPrimary').style.display='none';
 document.querySelectorAll('.nav-item[data-view]').forEach(b=>b.classList.remove('active'));
 document.querySelectorAll('[data-platform-view]').forEach(b=>b.classList.toggle('active',b.dataset.platformView===view));
 $('#sidebar')?.classList.remove('open');
}
function stat(a,b,c){return '<article class="stat-card"><div class="stat-top">'+esc(a)+'</div><div class="stat-value">'+esc(b)+'</div><div class="stat-foot">'+esc(c||'')+'</div></article>';}
function denied(){return '<section class="panel page-panel"><h3>Platform access is not assigned</h3><p class="muted">This account is a business user. Platform roles must be provisioned by the owner in the protected Firebase platformAccess collection. Users cannot promote themselves.</p></section>';}
async function loadProfiles(){const s=await getDocs(collection(db,'businessProfiles'));profiles=s.docs.map(d=>({id:d.id,...d.data()}));if(role==='owner'){const a=await getDocs(collection(db,'platformAccess'));platformRoles=a.docs.map(d=>({id:d.id,...d.data()}));}}
async function saveAdminRole(e){
 e.preventDefault();if(role!=='owner')return;
 const uid=String(new FormData(e.currentTarget).get('uid')||'').trim();
 if(!uid||uid===user.uid)return note('Enter another user’s exact Firebase UID.');
 await setDoc(doc(db,'platformAccess',uid),{role:'admin',createdAt:serverTimestamp()},{merge:true});
 await loadProfiles();$('#viewRoot').innerHTML=ownerView();bindAdminControls();note('Administrator access granted.');
}
async function revokeAdmin(uid){
 if(role!=='owner'||!confirm('Revoke administrator access for this UID?'))return;
 await deleteDoc(doc(db,'platformAccess',uid));await loadProfiles();$('#viewRoot').innerHTML=ownerView();bindAdminControls();note('Administrator access revoked.');
}
function bindAdminControls(){
 $('#adminRoleForm')?.addEventListener('submit',saveAdminRole);
 $('#viewRoot')?.querySelectorAll('[data-revoke-admin]').forEach(b=>b.addEventListener('click',()=>revokeAdmin(b.dataset.revokeAdmin)));
}

function directory(adminOnly){
 const rows=profiles.map(p=>'<tr><td><b>'+esc(p.businessName||'Business')+'</b><br><small>'+esc(p.contactEmail||'')+'</small></td><td>'+esc(p.country||'—')+'</td><td>'+esc(p.operatingModel||'—')+'</td><td>'+esc(p.industry||'—')+'</td><td>'+esc(p.city||'—')+'</td></tr>').join('');
 return '<section class="panel page-panel"><div class="panel-head"><div><h3>Business registrations</h3><p>Registered businesses by country, model and industry</p></div><button class="secondary-button" id="platformRefresh">Refresh</button></div>'+
 (rows?'<div class="table-wrap"><table><thead><tr><th>BUSINESS / CONTACT</th><th>COUNTRY</th><th>MODEL</th><th>INDUSTRY</th><th>LOCATION</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p class="muted">No business profiles found.</p>')+'</section>';
}
function ownerView(){
 if(role!=='owner')return denied();
 const countryCount=new Set(profiles.map(p=>p.country).filter(x=>x&&x!=='Not specified')).size;
 return '<div class="stats-grid">'+stat('Registered businesses',profiles.length,'Business profiles')+stat('Countries represented',countryCount,'Global reach')+stat('Online / hybrid',profiles.filter(p=>['Online','Both'].includes(p.operatingModel)).length,'Digital and hybrid')+stat('Offline',profiles.filter(p=>p.operatingModel==='Offline').length,'Physical locations')+'</div>'+directory(false)+
 '<section class="panel page-panel"><h3>Administrator access</h3><p class="muted">Grant or revoke administrator access using the exact Firebase Authentication UID. Only the platform owner can make these changes.</p><form id="adminRoleForm" class="growth-form"><div class="field full"><label>Firebase user UID *</label><input name="uid" required autocomplete="off" placeholder="Paste the exact Firebase Auth UID"></div><div class="field full"><button class="primary-button" type="submit">Grant administrator access</button></div></form><div class="table-wrap"><table><thead><tr><th>USER UID</th><th>ROLE</th><th>ACTION</th></tr></thead><tbody>'+(platformRoles.filter(p=>p.role==='admin').map(p=>'<tr><td>'+esc(p.id)+'</td><td>ADMIN</td><td><button class="text-button" data-revoke-admin="'+esc(p.id)+'">Revoke access</button></td></tr>').join('')||'<tr><td colspan="3">No administrators assigned.</td></tr>')+'</tbody></table></div></section>';
}
function adminView(){
 if(!['owner','admin'].includes(role))return denied();
 return '<div class="stats-grid">'+stat('Businesses',profiles.length,'Registered profiles')+stat('Countries',new Set(profiles.map(p=>p.country).filter(Boolean)).size,'Countries represented')+stat('Online / hybrid',profiles.filter(p=>['Online','Both'].includes(p.operatingModel)).length,'Digital and hybrid')+stat('Offline',profiles.filter(p=>p.operatingModel==='Offline').length,'Physical businesses')+'</div>'+directory(true);
}
function profileView(p){
 return '<section class="panel page-panel"><h3>Business profile</h3><p class="muted">Update the country, operating model and industry for your business. This helps BizPilot understand its international business community.</p><form id="businessProfileForm" class="growth-form">'+
 '<div class="field"><label>Business name *</label><input name="businessName" required value="'+esc(p.businessName||'My business')+'"></div>'+
 '<div class="field"><label>Country *</label><input name="country" required value="'+esc(p.country==='Not specified'?'':p.country||'')+'"></div>'+
 '<div class="field"><label>Operating model *</label><select name="operatingModel" required><option value="">Choose one</option>'+['Online','Offline','Both'].map(v=>'<option '+(p.operatingModel===v?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'+
 '<div class="field"><label>Industry *</label><input name="industry" required value="'+esc(p.industry==='Not specified'?'':p.industry||'')+'"></div>'+
 '<div class="field"><label>City / state</label><input name="city" value="'+esc(p.city||'')+'"></div>'+
 '<div class="field"><label>Website</label><input name="website" type="url" value="'+esc(p.website||'')+'"></div>'+
 '<div class="field"><label>Customer reach *</label><select name="reach" required><option value="">Choose one</option>'+['Local','National','International','Worldwide'].map(v=>'<option '+(p.reach===v?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'+
 '<div class="field full"><label>Account email</label><input value="'+esc(user.email||'')+'" disabled></div><div class="field full"><button class="primary-button">Save business profile</button></div></form></section>';
}
async function saveBusinessProfile(e){
 e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget).entries()),w=workspace(),owner=w.owner||{};
 const p={uid:user.uid,contactEmail:user.email||'',ownerName:owner.fullName||user.displayName||'',businessName:String(d.businessName).trim(),country:String(d.country).trim(),operatingModel:d.operatingModel,industry:String(d.industry).trim(),city:String(d.city||'').trim(),website:String(d.website||'').trim(),reach:d.reach,updatedAt:serverTimestamp()};
 await setDoc(doc(db,'businessProfiles',user.uid),p,{merge:true});
 w.businessName=p.businessName;w.owner={...owner,country:p.country,businessType:p.operatingModel,industry:p.industry,businessAddress:p.city,website:p.website,businessReach:p.reach};
 localStorage.setItem(WORKSPACE_KEY,JSON.stringify(w));
 await setDoc(doc(db,'users',user.uid,'workspace','main'),{businessName:w.businessName,owner:w.owner,updatedAt:serverTimestamp()},{merge:true});
 note('Business profile updated.');await openView('profile');
}

async function loadProspects(){const s=await getDocs(collection(db,'users',user.uid,'growthProspects'));prospects=s.docs.map(d=>({id:d.id,...d.data()}));}
function growthView(){
 const candidateRows=candidates.map((p,i)=>'<tr><td><b>'+esc(p.business)+'</b><br><small>'+esc(p.email)+'</small></td><td>'+esc(p.country||'—')+'</td><td><a href="'+esc(p.sourceUrl)+'" target="_blank" rel="noopener">Open source ↗</a></td><td><button class="text-button" data-save-candidate="'+i+'">Save prospect</button></td></tr>').join('');
 const rows=prospects.map(p=>'<tr><td><b>'+esc(p.business)+'</b><br><small>'+esc(p.email)+'</small></td><td>'+esc(p.country||'—')+'</td><td>'+esc(p.industry||'—')+'</td><td><a href="'+esc(p.sourceUrl)+'" target="_blank" rel="noopener">Source ↗</a></td><td>'+esc(p.basis)+'</td><td>'+(p.optOut?'Opted out':'Eligible')+'</td><td><button class="text-button" data-remove="'+esc(p.id)+'">Remove</button></td></tr>').join('');
 return '<section class="panel page-panel"><h3>Business prospect discovery</h3><p class="muted">Save relevant public business contact addresses with the source URL and a documented lawful contact basis.</p><div class="growth-callout"><b>Responsible outreach</b><p>Public availability is not blanket permission to market. Respect each country’s rules, avoid private personal addresses, record why contact is relevant and honour opt-outs.</p></div>'+
 '<form id="discoveryForm" class="growth-form"><div class="field full"><label>Business type or search phrase *</label><input name="query" required placeholder="e.g. independent accounting firms"></div><div class="field"><label>Country</label><input name="country" placeholder="e.g. Ghana"></div><div class="field"><label>Industry</label><input name="industry" placeholder="e.g. professional services"></div><div class="field"><label>Operating model</label><select name="operatingModel"><option value="">Any</option><option>Online</option><option>Offline</option><option>Both</option></select></div><div class="field"><label>Email discovery Worker URL</label><input name="endpoint" type="url" value="'+esc(endpoint)+'" placeholder="https://your-worker.workers.dev"></div><div class="field full"><button class="primary-button" type="submit">Search public business websites</button></div></form><section class="panel-subsection"><h3>Discovered public business contacts</h3><p class="growth-form-note">Only role-based business addresses are shown. Results are subject to robots.txt checks and must be reviewed before saving or contacting.</p><div class="table-wrap"><table><thead><tr><th>BUSINESS / EMAIL</th><th>COUNTRY</th><th>PUBLIC SOURCE</th><th>ACTION</th></tr></thead><tbody>'+(candidateRows||'<tr><td colspan="4">Run a search to discover public business contacts.</td></tr>')+'</tbody></table></div></section>'+
 '<form id="prospectForm" class="growth-form"><div class="field"><label>Business name *</label><input name="business" required></div><div class="field"><label>Business email *</label><input name="email" type="email" required></div><div class="field"><label>Country</label><input name="country"></div><div class="field"><label>Industry</label><input name="industry"></div><div class="field"><label>Website</label><input name="website" type="url"></div><div class="field"><label>Public source URL *</label><input name="sourceUrl" type="url" required placeholder="https://..."></div><div class="field full"><label>Contact basis *</label><input name="basis" required placeholder="Why this business contact is relevant"></div><div class="field full"><label><input name="optOut" type="checkbox"> Do not contact / opted out</label></div><div class="field full"><button class="primary-button">Save prospect</button></div></form>'+
 '<div class="growth-search"><b>Find public business contacts</b><p>Search company websites and public business directories, then review each result and save its original source.</p><a target="_blank" rel="noopener" href="https://www.google.com/search?q='+encodeURIComponent('business directory company contact email')+'">Search public business directories ↗</a></div>'+
 '<section class="panel-subsection"><h3>Prospects ('+prospects.length+')</h3><div class="table-wrap"><table><thead><tr><th>BUSINESS / EMAIL</th><th>COUNTRY</th><th>INDUSTRY</th><th>SOURCE</th><th>CONTACT BASIS</th><th>STATUS</th><th></th></tr></thead><tbody>'+(rows||'<tr><td colspan="7">No prospects saved yet.</td></tr>')+'</tbody></table></div></section>'+
 '<section class="panel-subsection"><h3>BizPilot launch announcement</h3><form id="campaignForm" class="growth-form"><div class="field full"><label>Subject *</label><input name="subject" required value="Introducing BizPilot — a clearer way to manage your business"></div><div class="field full"><label>Message *</label><textarea name="body" rows="7" required>Hello {{business}},\n\nWe’d like to introduce BizPilot, a business workspace for organising products and services, sales, purchases, customers, expenses and business performance.\n\nExplore the platform and create your workspace:\nhttps://etidoz1.github.io/business-management-platform/\n\nIf this introduction is not relevant, please use the unsubscribe link in this email.\n\nRegards,\nThe BizPilot team</textarea></div><div class="field full"><label>Email Worker URL</label><input name="endpoint" type="url" value="'+esc(endpoint)+'" placeholder="https://your-worker.workers.dev"></div><div class="field full"><label><input name="approve" type="checkbox"> I reviewed the recipients, sources, contact basis and message and approve this campaign.</label></div><div class="field full"><button class="primary-button" type="submit">Send approved campaign ('+prospects.filter(p=>!p.optOut).length+')</button></div></form><p class="growth-form-note">Requires the separately deployed Cloudflare Worker, verified Resend sender domain and owner UID allow-list. All eligible saved prospects can be processed in sequential batches of 20. Each address is sent at most once per UTC week; previously contacted addresses are skipped.</p></section></section>';
}
async function openView(view){
 if(!user)return;const titles={profile:['Business profile','Your business <span>identity.</span>','Update your country, operating model, industry and customer reach.'],owner:['Owner dashboard','Platform-wide <span>owner control.</span>','Global business registrations and platform oversight.'],admin:['Admin dashboard','Platform operations <span>at a glance.</span>','Monitor registered businesses and platform activity.'],growth:['Growth & email','Find businesses. <span>Grow BizPilot.</span>','Discover prospects, prepare launch announcements and manage outreach.']};
 activeView=view;heading(titles[view][0],titles[view][1],titles[view][2],view);const root=$('#viewRoot');root.innerHTML='<section class="panel page-panel"><p class="muted">Loading…</p></section>';
 try{
  if(view==='owner'&&role!=='owner'){root.innerHTML=denied();return;}
  if(view==='admin'&&!['owner','admin'].includes(role)){root.innerHTML=denied();return;}
  if(view==='growth'&&role!=='owner'){root.innerHTML=denied();return;}
  if(view==='profile'){const p=await getDoc(doc(db,'businessProfiles',user.uid));root.innerHTML=profileView(p.exists()?p.data():{});$('#businessProfileForm')?.addEventListener('submit',saveBusinessProfile);return;}
  await loadProfiles();if(view==='growth')await loadProspects();
  root.innerHTML=view==='owner'?ownerView():view==='admin'?adminView():growthView();if(view==='owner')bindAdminControls();
  $('#platformRefresh')?.addEventListener('click',()=>openView(view));
  $('#discoveryForm')?.addEventListener('submit',discoverBusinesses);
  root.querySelectorAll('[data-save-candidate]').forEach(b=>b.addEventListener('click',()=>saveCandidate(Number(b.dataset.saveCandidate))));
  $('#prospectForm')?.addEventListener('submit',saveProspect);
  $('#campaignForm')?.addEventListener('submit',sendCampaign);
  root.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',async()=>{await deleteDoc(doc(db,'users',user.uid,'growthProspects',b.dataset.remove));await loadProspects();root.innerHTML=growthView();bindGrowth();note('Prospect removed.');}));
 }catch(e){root.innerHTML='<section class="panel page-panel"><h3>Could not load this view</h3><p class="muted">'+esc(e.message)+'</p><p class="growth-form-note">Check Firestore rules and the platformAccess role document.</p></section>';}
}
function bindGrowth(){ $('#discoveryForm')?.addEventListener('submit',discoverBusinesses);$('#prospectForm')?.addEventListener('submit',saveProspect);$('#campaignForm')?.addEventListener('submit',sendCampaign);$('#viewRoot')?.querySelectorAll('[data-save-candidate]').forEach(b=>b.addEventListener('click',()=>saveCandidate(Number(b.dataset.saveCandidate))));$('#viewRoot')?.querySelectorAll('[data-remove]').forEach(b=>b.addEventListener('click',async()=>{await deleteDoc(doc(db,'users',user.uid,'growthProspects',b.dataset.remove));await loadProspects();$('#viewRoot').innerHTML=growthView();bindGrowth();}));}
async function discoverBusinesses(e){
 e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f).entries()),url=String(d.endpoint||'').trim().replace(/\/+$/,'');
 if(!url)return note('Enter the deployed email Worker URL first.');
 const button=f.querySelector('button[type=submit]');button.disabled=true;button.textContent='Searching public websites…';
 try{
  localStorage.setItem('bizpilot_email_endpoint',url);endpoint=url;
  const token=await user.getIdToken(),response=await fetch(url+'/discover',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({query:d.query,country:d.country,industry:d.industry,operatingModel:d.operatingModel})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Discovery search failed.');
  candidates=Array.isArray(result.candidates)?result.candidates:[];$('#viewRoot').innerHTML=growthView();bindGrowth();note('Discovery found '+candidates.length+' public business contact(s). Review each before saving.');
 }catch(err){note('Business discovery failed: '+err.message);}finally{if(button.isConnected){button.disabled=false;button.textContent='Search public business websites';}}
}
async function saveCandidate(index){
 const p=candidates[index];if(!p)return;
 if(prospects.some(x=>x.email.toLowerCase()===String(p.email).toLowerCase()))return note('This email is already in your prospect list.');
 await setDoc(doc(collection(db,'users',user.uid,'growthProspects')),{business:p.business,email:p.email,country:p.country||'',industry:p.industry||'',website:p.website||'',sourceUrl:p.sourceUrl,basis:p.basis,optOut:false,createdAt:serverTimestamp()});
 await loadProspects();$('#viewRoot').innerHTML=growthView();bindGrowth();note('Reviewed prospect saved.');
}

async function saveProspect(e){
 e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f).entries()),email=String(d.email||'').trim().toLowerCase();
 if(prospects.some(p=>p.email.toLowerCase()===email))return note('That email is already saved.');
 await setDoc(doc(collection(db,'users',user.uid,'growthProspects')),{business:String(d.business).trim(),email,country:String(d.country||'').trim(),industry:String(d.industry||'').trim(),website:String(d.website||'').trim(),sourceUrl:String(d.sourceUrl||'').trim(),basis:String(d.basis||'').trim(),optOut:d.optOut==='on',createdAt:serverTimestamp()});
 await loadProspects();$('#viewRoot').innerHTML=growthView();bindGrowth();note('Prospect saved.');
}
async function sendCampaign(e){
 e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f).entries()),url=String(d.endpoint||'').trim().replace(/\/+$/,'');
 if(!url)return note('Deploy the email Worker and enter its URL first.');
 if(d.approve!=='on')return note('Review and approve the campaign first.');
 const targets=prospects.filter(p=>!p.optOut&&p.email&&p.sourceUrl&&p.basis);if(!targets.length)return note('No eligible prospects found.');
 if(!confirm('Process '+targets.length+' eligible prospects in batches of 20? Addresses already contacted this week will be skipped automatically.'))return;
 const button=f.querySelector('button[type=submit]');button.disabled=true;button.textContent='Sending…';
 try{
  localStorage.setItem('bizpilot_email_endpoint',url);endpoint=url;
  const token=await user.getIdToken();let totalSent=0,totalFailed=0,totalSkipped=0;const batchSize=20;
  for(let start=0;start<targets.length;start+=batchSize){
   const batch=targets.slice(start,start+batchSize);
   button.textContent='Sending '+Math.min(start+batch.length,targets.length)+' of '+targets.length+'…';
   const response=await fetch(url+'/send-campaign',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({subject:d.subject,body:d.body,recipients:batch.map(p=>({business:p.business,email:p.email,sourceUrl:p.sourceUrl,basis:p.basis}))})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||'Email service error');
   totalSent+=Number(result.sent||0);totalFailed+=Number(result.failed||0);totalSkipped+=Number(result.skipped||0);
  }
  note('Completed '+targets.length+' prospects: '+totalSent+' sent, '+totalSkipped+' skipped, '+totalFailed+' failed.');
 }catch(err){note('Campaign not sent: '+err.message);}finally{button.disabled=false;button.textContent='Send approved campaign ('+prospects.filter(p=>!p.optOut).length+')';}
}
installRegistration();
onAuthStateChanged(auth,async u=>{
 user=u;if(!u||!u.emailVerified){document.querySelectorAll('[data-platform-view],.platform-nav-label').forEach(n=>n.remove());return;}
 try{
  await syncProfile(u);const a=await getDoc(doc(db,'platformAccess',u.uid));role=a.exists()?String(a.data().role||'user'):'user';
  addNav();
 }catch(e){role='user';note('Platform profile setup: '+e.message);}
});
