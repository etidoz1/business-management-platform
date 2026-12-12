import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';
import { initBizPilotAssistant } from './ai-assistant.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, reload, signOut, updateProfile } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { initializeFirestore, doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB1cF4KZeAfqscsjmdYfuMOLQRCjoXUQOY',
  authDomain: 'business-management-plat-bc26e.firebaseapp.com',
  projectId: 'business-management-plat-bc26e',
  storageBucket: 'business-management-plat-bc26e.firebasestorage.app',
  messagingSenderId: '888712036408',
  appId: '1:888712036408:web:12fd645d5038d28b4466cd',
  measurementId: 'G-GT8KMCV3J8'
};
const firebaseApp = initializeApp(firebaseConfig);

// App Check sends verification tokens; enforcement remains controlled in Firebase Console.
const appCheck = initializeAppCheck(firebaseApp, {
  provider: new ReCaptchaEnterpriseProvider('6LcVT0QuAAAAAG2lL_2CTn840oxWGdVno9bxfb74'),
  isTokenAutoRefreshEnabled: true
});
const auth = getAuth(firebaseApp);
const db = initializeFirestore(firebaseApp, { experimentalForceLongPolling: true });
// Firebase still owns the email action URL for this project. This continue URL
// returns users to BizPilot after Firebase completes the verification action.
const emailVerificationSettings = {
  url: 'https://etidoz1.github.io/business-management-platform/?emailVerified=1',
  handleCodeInApp: false
};
let cloudReady = false;
let authMode = 'login';

const STORE_KEY='bizpilot_workspace_v1';
const initialState={products:[],orders:[],customers:[],purchases:[],sales:[],inventoryMovements:[],expenses:[],businessName:'My business',owner:{fullName:'',email:'',phone:'',jobTitle:'Business owner',businessType:'',businessAddress:'',country:'Nigeria',website:'',description:''}};
let state=loadState(),currentView='overview',searchTerm='',toastTimer;
const $=s=>document.querySelector(s);
const money=n=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(Number(n)||0);
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loadState(){try{const saved=JSON.parse(localStorage.getItem(STORE_KEY)||'{}');return {...initialState,...saved,products:Array.isArray(saved.products)?saved.products:[],orders:Array.isArray(saved.orders)?saved.orders:[],customers:Array.isArray(saved.customers)?saved.customers:[],purchases:Array.isArray(saved.purchases)?saved.purchases:[],sales:Array.isArray(saved.sales)?saved.sales:[],inventoryMovements:Array.isArray(saved.inventoryMovements)?saved.inventoryMovements:[],expenses:Array.isArray(saved.expenses)?saved.expenses:[]}}catch{return {...initialState}}}
function saveState(){
  localStorage.setItem(STORE_KEY,JSON.stringify(state));
  const user=auth.currentUser;
  if(cloudReady && user){
    setDoc(doc(db,'users',user.uid,'workspace','main'),{...state,updatedAt:serverTimestamp()})
      .catch(error=>notify('Cloud save failed: '+error.message));
  }
}
function notify(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600)}
function today(){return new Date().toLocaleDateString('en-NG',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
$('#todayLabel').textContent=today().toUpperCase();
const viewMeta={overview:['Overview',"Good morning. <span>Here's your overview.</span>","A clear picture of what's happening in your business.",'Add product'],products:['Products & services','Your catalogue. <span>All in one place.</span>','Manage what you sell and keep stock information up to date.','Add product'],orders:['Orders','Keep every order <span>moving forward.</span>','Review customer requests and update order status.','Add order'],purchases:['Purchases','Track what your business <span>buys.</span>','Review supplier purchases separately from operating expenses.','Ask AI to record a purchase'],sales:['Sales','Track what your business <span>sells.</span>','Review item sales, revenue and whether stock was updated.','Ask AI to record a sale'],customers:['Customers','Know the people <span>behind the orders.</span>','Keep customer details organised in one workspace.','Add customer'],expenses:['Expenses','Understand where <span>money goes.</span>','Record business spending and keep an eye on costs.','Add expense'],reports:['Reports','See the bigger <span>business picture.</span>','A simple summary of recorded sales and expenses.','Add product'],profit:['Profit & Loss','Know where your business <span>stands.</span>','Review recorded gross profit, operating expenses and cost-data completeness.','Add product'],settings:['Settings','Make this workspace <span>yours.</span>','Manage your business profile and workspace records.','Add product'],owner:['Business owner','Your profile <span>and business details.</span>','Manage the owner contact and business information saved in this browser.','Save profile']};
function setView(view){currentView=view;searchTerm='';document.querySelectorAll('.nav-item[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));const m=viewMeta[view]||viewMeta.overview;$('#pageCrumb').textContent=m[0];$('#pageTitle').innerHTML=m[1];$('#pageSubtitle').textContent=m[2];$('#primaryLabel').textContent=m[3];$('#addPrimary').style.display=['overview','purchases','sales','reports','profit','settings','owner'].includes(view)?'none':'inline-flex';render();$('#sidebar').classList.remove('open')}
function statCard(label,value,icon,foot=''){return '<article class="stat-card"><div class="stat-top">'+label+'<span class="stat-icon">'+icon+'</span></div><div class="stat-value">'+value+'</div><div class="stat-foot">'+foot+'</div></article>'}
function empty(title,desc,button,action){return '<div class="empty-state"><div class="empty-icon">✦</div><b>'+title+'</b><p>'+desc+'</p>'+(button?'<button class="secondary-button" data-action="'+action+'">＋ '+button+'</button>':'')+'</div>'}
function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'}
function monthlyPerformance(){
  const now=new Date(),months=[];
  for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);months.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),label:d.toLocaleDateString('en',{month:'short'}),sales:0,expenses:0});}
  const map=new Map(months.map(m=>[m.key,m]));
  for(const x of (state.sales||[])){const m=map.get(String(x.date||'').slice(0,7));if(m)m.sales+=Number(x.total||0);}
  for(const x of (state.expenses||[])){const m=map.get(String(x.date||'').slice(0,7));if(m)m.expenses+=Number(x.amount||0);}
  return months;
}
function performanceChart(){
  const months=monthlyPerformance(),max=Math.max(1,...months.flatMap(m=>[m.sales,m.expenses]));
  const bars=months.map(m=>'<div class="bar-group"><div class="bar-pair"><span class="bar revenue-bar" style="height:'+Math.max(m.sales?4:0,m.sales/max*142)+'px" title="Sales '+money(m.sales)+'"></span><span class="bar expense-bar" style="height:'+Math.max(m.expenses?4:0,m.expenses/max*142)+'px" title="Expenses '+money(m.expenses)+'"></span></div><span class="bar-label">'+m.label+'</span></div>').join('');
  return '<section class="panel chart-panel"><div class="panel-head"><div><h3>Sales vs operating expenses</h3><p>Monthly recorded activity · last six months</p></div><button class="text-button" data-view="profit">View Profit &amp; Loss →</button></div><div class="chart-legend"><span><i class="legend-revenue"></i> Sales</span><span><i class="legend-expense"></i> Operating expenses</span></div>'+(months.some(m=>m.sales||m.expenses)?'<div class="chart">'+bars+'</div>':'<div class="chart-empty">Your monthly bar chart will appear when sales or expenses are recorded.</div>')+'</section>';
}
function overview(){
  const salesRevenue=(state.sales||[]).reduce((n,x)=>n+Number(x.total||0),0);
  const orderRevenue=state.orders.filter(o=>o.status==='Completed').reduce((n,o)=>n+Number(o.total||0),0);
  const purchaseSpend=(state.purchases||[]).reduce((n,p)=>n+Number(p.total||0),0);
  const expenses=state.expenses.reduce((n,e)=>n+Number(e.amount||0),0);
  const receivables=(state.sales||[]).reduce((n,x)=>n+Number(x.balanceDue||0),0);
  const payables=(state.purchases||[]).reduce((n,x)=>n+Number(x.balanceDue||0),0);
  const stock=state.products.reduce((n,p)=>n+Number(p.stock||0),0);
  const activity=[
    ...(state.sales||[]).map(x=>({date:x.date,type:'Sale',name:x.name,detail:x.customer||'Customer not specified',amount:x.total})),
    ...(state.purchases||[]).map(x=>({date:x.date,type:'Purchase',name:x.name,detail:x.supplier||'Supplier not specified',amount:x.total})),
    ...state.expenses.map(x=>({date:x.date,type:'Expense',name:x.title,detail:x.category||'Operating expense',amount:x.amount})),
    ...state.orders.map(x=>({date:x.date,type:'Order',name:'Customer order',detail:x.customer,amount:x.total}))
  ].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,8);
  const activityRows=activity.map(x=>'<tr><td>'+escapeHtml(x.date||'—')+'</td><td>'+escapeHtml(x.type)+'</td><td><b>'+escapeHtml(x.name)+'</b><br><small>'+escapeHtml(x.detail)+'</small></td><td>'+money(x.amount)+'</td></tr>').join('');
  return '<section class="bizpilot-showcase" aria-label="Business inspiration gallery"><div class="showcase-heading"><span>THE BIZPILOT SHOWCASE</span><small>Ideas and tools for a smarter business day</small></div><div class="showcase-window"><div class="showcase-track"><div class="showcase-card"><img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=900&q=80" alt="Modern retail store interior"><span>Run your store with confidence</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80" alt="Business analytics on a laptop"><span>Turn numbers into clear decisions</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1556740749-887f6717d7e4?auto=format&fit=crop&w=900&q=80" alt="Customer making a card payment"><span>Keep every sale moving</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=900&q=80" alt="Small business team collaborating"><span>Build better customer relationships</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80" alt="Organised warehouse inventory"><span>Stay on top of your inventory</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=900&q=80" alt="Modern retail store interior"><span>Run your store with confidence</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80" alt="Business analytics on a laptop"><span>Turn numbers into clear decisions</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1556740749-887f6717d7e4?auto=format&fit=crop&w=900&q=80" alt="Customer making a card payment"><span>Keep every sale moving</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=900&q=80" alt="Small business team collaborating"><span>Build better customer relationships</span></div><div class="showcase-card"><img src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80" alt="Organised warehouse inventory"><span>Stay on top of your inventory</span></div></div></div></section><div class="stats-grid">'+
    statCard('Itemised sales revenue',money(salesRevenue),'↗',(state.sales||[]).length+' sales')+
    statCard('Completed order value',money(orderRevenue),'⇄',state.orders.length+' orders')+
    statCard('Stock purchases',money(purchaseSpend),'▤',(state.purchases||[]).length+' purchases')+
    statCard('Operating expenses',money(expenses),'↘',state.expenses.length+' entries')+
    statCard('Customer balances due',money(receivables),'＋','From itemised sales')+
    statCard('Supplier balances due',money(payables),'－','From stock purchases')+
  '</div>'+performanceChart()+'<div class="dashboard-grid"><div><section class="panel"><div class="panel-head"><div><h3>Recent business activity</h3><p>Sales, purchases, expenses and orders in this workspace</p></div><span class="status">WORKSPACE DATA</span></div>'+
    (activityRows?table(['DATE','TYPE','DESCRIPTION','AMOUNT'],activityRows):empty('No business activity yet','Approved sales, purchases, expenses and orders will appear here.','Record activity','open-ai'))+
    '<p class="muted" style="font-size:10px;margin:12px 0 0">Itemised sales and completed orders are shown separately to avoid double counting.</p></section></div><div><section class="panel"><div class="panel-head"><div><h3>Stock snapshot</h3><p>'+stock+' units across '+state.products.length+' catalogue items</p></div><button class="text-button" data-view="products">Manage →</button></div>'+stockSnapshot()+'</section><section class="panel"><div class="panel-head"><h3>Quick actions</h3></div><div class="list-row"><span class="stat-icon">＋</span><div class="list-main"><b>Add a product</b><small>Set up the catalogue before tracking stock</small></div><button class="text-button" type="button" data-action="add-product" aria-label="Open the product form">Add product</button></div><div class="list-row"><span class="stat-icon">✦</span><div class="list-main"><b>Record business activity</b><small>Prepare purchases, sales and expenses with AI</small></div><button class="text-button" type="button" data-action="open-ai" aria-label="Open the BizPilot AI assistant">Open AI assistant</button></div></section><section class="panel"><div class="panel-head"><h3>Cloud workspace</h3></div><p class="muted" style="font-size:10px;line-height:1.7;margin:0">This signed-in workspace is stored in Firebase Firestore and synchronised when connected. Payment processing, staff permissions and automated server-side backups are not enabled.</p></section></div></div>';
}
function stockSnapshot(){if(!state.products.length)return empty('Your catalogue is empty','Add products or services to start tracking your business.','Add product','add-product');return state.products.slice(0,5).map(p=>'<div class="list-row"><span class="product-thumb">▤</span><div class="list-main"><b>'+escapeHtml(p.name)+'</b><small>'+escapeHtml(p.category||'General')+' · '+escapeHtml(p.unit||'unit not set')+'</small></div><span class="status '+(p.stock<5?'low':'')+'">'+p.stock+' '+escapeHtml(p.unit||'units')+' left</span></div>').join('')}
function productsView(){const rows=state.products.filter(p=>(p.name+' '+p.category).toLowerCase().includes(searchTerm)).map(p=>'<tr><td><div class="product-cell"><span class="product-thumb">▤</span><b>'+escapeHtml(p.name)+'</b></div></td><td>'+escapeHtml(p.category||'General')+'</td><td>'+escapeHtml(p.unit||'—')+'</td><td>'+money(p.price)+'</td><td>'+(p.costPrice!=null&&p.costPrice!==''?money(p.costPrice):'—')+'</td><td>'+p.stock+'</td><td><span class="status '+(p.stock<5?'low':'')+'">'+(p.stock<5?'Low stock':'In stock')+'</span></td><td><button class="text-button" data-delete="products" data-id="'+p.id+'">Delete</button></td></tr>').join('');return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Product catalogue</h3><p class="section-desc">Add products or services and maintain your prices and stock.</p></div><button class="primary-button" data-action="add-product">＋ Add product</button></div><div class="toolbar"><input class="search-input" id="searchBox" placeholder="Search products..." value="'+escapeHtml(searchTerm)+'"><span class="muted">'+state.products.length+' items</span></div>'+(rows?table(['PRODUCT','CATEGORY','STOCK UNIT','SELLING PRICE','KNOWN UNIT COST','STOCK','AVAILABILITY','ACTION'],rows):empty('No products found','Add your first product or change your search.','Add product','add-product'))+'</section>'}
function ordersView(){const rows=state.orders.filter(o=>(o.customer+' '+o.status+' '+o.id).toLowerCase().includes(searchTerm)).slice().reverse().map(o=>'<tr><td><b>#'+o.id+'</b></td><td>'+escapeHtml(o.customer)+'</td><td>'+escapeHtml(o.date)+'</td><td>'+money(o.total)+'</td><td><select class="filter-select" data-status="'+o.id+'">'+['Pending','Processing','Completed','Cancelled'].map(s=>'<option '+(s===o.status?'selected':'')+'>'+s+'</option>').join('')+'</select></td><td><button class="text-button" data-delete="orders" data-id="'+o.id+'">Delete</button></td></tr>').join('');return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Order management</h3><p class="section-desc">Record orders and follow them through fulfilment.</p></div><button class="primary-button" data-action="add-order">＋ Add order</button></div><div class="toolbar"><input class="search-input" id="searchBox" placeholder="Search orders or customers..." value="'+escapeHtml(searchTerm)+'"></div>'+(rows?table(['ORDER','CUSTOMER','DATE','TOTAL','STATUS','ACTION'],rows):empty('No orders recorded','Orders you add will appear here.','Add order','add-order'))+'</section>'}
function customersView(){
  const names=[...new Set([...(state.sales||[]).map(x=>String(x.customer||'').trim()),...state.orders.map(x=>String(x.customer||'').trim())].filter(Boolean))];
  const rows=names.filter(c=>c.toLowerCase().includes(searchTerm)).map(c=>{
    const sales=(state.sales||[]).filter(x=>x.customer===c);
    const orders=state.orders.filter(x=>x.customer===c);
    const revenue=sales.reduce((n,x)=>n+Number(x.total||0),0)+orders.filter(x=>x.status==='Completed').reduce((n,x)=>n+Number(x.total||0),0);
    const due=sales.reduce((n,x)=>n+Number(x.balanceDue||0),0);
    return '<tr><td><div class="product-cell"><span class="list-avatar">'+escapeHtml(c.slice(0,1).toUpperCase())+'</span><b>'+escapeHtml(c)+'</b></div></td><td>'+sales.length+'</td><td>'+orders.length+'</td><td>'+money(revenue)+'</td><td>'+money(due)+'</td><td>Sales and orders</td></tr>';
  }).join('');
  return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Customers</h3><p class="section-desc">Customers are gathered from itemised sales and customer orders.</p></div><button class="primary-button" data-action="add-order">＋ Record order</button></div><div class="toolbar"><input class="search-input" id="searchBox" placeholder="Search customers..." value="'+escapeHtml(searchTerm)+'"></div>'+(rows?table(['CUSTOMER','ITEMISED SALES','ORDERS','RECORDED VALUE','BALANCE DUE','SOURCE'],rows):empty('No customers yet','Customer names from approved sales and orders will appear here.','Record order','add-order'))+'</section>';
}
function purchasesView(){
  const all=state.purchases||[];
  const list=all.slice().reverse().filter(p=>(p.name+' '+(p.supplier||'')+' '+(p.date||'')).toLowerCase().includes(searchTerm));
  const rows=list.map(p=>'<tr><td><b>'+escapeHtml(p.name)+'</b></td><td>'+escapeHtml(p.quantity)+' '+escapeHtml(p.unit)+'</td><td>'+money(p.total)+'</td><td>'+escapeHtml(p.supplier||'—')+'</td><td>'+escapeHtml(p.paymentStatus||'Unknown')+'</td><td>'+(p.balanceDue!=null?money(p.balanceDue):'Unknown')+'</td><td>'+escapeHtml(p.date||'—')+'</td><td><span class="status '+(p.inventoryStatus==='updated'?'':'pending')+'">'+(p.inventoryStatus==='updated'?'Stock updated':p.inventoryStatus==='insufficient_stock'?'Insufficient stock':p.inventoryStatus==='unit_mismatch'?'Unit mismatch':'No catalogue match')+'</span></td></tr>').join('');
  const total=all.reduce((n,p)=>n+Number(p.total||0),0),due=all.reduce((n,p)=>n+Number(p.balanceDue||0),0);
  const suppliers=[...new Set(all.map(p=>String(p.supplier||'').trim()).filter(Boolean))];
  const supplierRows=suppliers.map(name=>{const records=all.filter(p=>p.supplier===name);return '<tr><td><b>'+escapeHtml(name)+'</b></td><td>'+records.length+'</td><td>'+money(records.reduce((n,p)=>n+Number(p.total||0),0))+'</td><td>'+money(records.reduce((n,p)=>n+Number(p.balanceDue||0),0))+'</td></tr>';}).join('');
  return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Purchase records</h3><p class="section-desc">Stock purchases and supplier balances are tracked separately from operating expenses.</p></div><button class="secondary-button" data-action="open-ai">✦ Record with AI</button></div><div class="metric-strip"><div class="mini-metric"><small>Total purchase value</small><b>'+money(total)+'</b></div><div class="mini-metric"><small>Purchase entries</small><b>'+all.length+'</b></div><div class="mini-metric"><small>Supplier balances due</small><b>'+money(due)+'</b></div></div><div class="toolbar"><input class="search-input" id="searchBox" placeholder="Search item or supplier..." value="'+escapeHtml(searchTerm)+'"></div>'+(rows?table(['ITEM','QUANTITY','TOTAL COST','SUPPLIER','PAYMENT','BALANCE DUE','DATE','INVENTORY'],rows):empty('No purchases recorded','Ask BizPilot AI to record stock purchases.','Open AI assistant','open-ai'))+(supplierRows?'<section class="panel" style="margin-top:18px"><div class="panel-head"><div><h3>Suppliers</h3><p>Supplier totals and outstanding balances from purchase records</p></div></div>'+table(['SUPPLIER','PURCHASES','PURCHASE VALUE','BALANCE DUE'],supplierRows)+'</section>':'')+'</section>';
}
function salesView(){const list=(state.sales||[]).slice().reverse().filter(x=>(x.name+' '+(x.customer||'')+' '+(x.date||'')).toLowerCase().includes(searchTerm));const rows=list.map(x=>'<tr><td><b>'+escapeHtml(x.name)+'</b></td><td>'+escapeHtml(x.quantity)+' '+escapeHtml(x.unit)+'</td><td>'+money(x.total)+'</td><td>'+escapeHtml(x.customer||'—')+'</td><td>'+escapeHtml(x.paymentStatus||'Unknown')+'</td><td>'+(x.balanceDue!=null?money(x.balanceDue):'Unknown')+'</td><td>'+escapeHtml(x.date||'—')+'</td><td><span class="status '+(x.inventoryStatus==='updated'?'':'pending')+'">'+(x.inventoryStatus==='updated'?'Stock deducted':x.inventoryStatus==='insufficient_stock'?'Insufficient stock':x.inventoryStatus==='unit_mismatch'?'Unit mismatch':'No catalogue match')+'</span></td><td>'+(Number.isFinite(Number(x.grossProfit))?money(x.grossProfit):'Not calculated')+'</td></tr>').join('');const revenue=(state.sales||[]).reduce((n,x)=>n+Number(x.total||0),0);const knownProfit=(state.sales||[]).filter(x=>Number.isFinite(Number(x.grossProfit))).reduce((n,x)=>n+Number(x.grossProfit),0);const knownCount=(state.sales||[]).filter(x=>Number.isFinite(Number(x.grossProfit))).length;return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Sales records</h3><p class="section-desc">Sales revenue is separate from profit. Profit appears only when cost information is known.</p></div><button class="secondary-button" data-action="open-ai">✦ Record with AI</button></div><div class="metric-strip"><div class="mini-metric"><small>Recorded sales revenue</small><b>'+money(revenue)+'</b></div><div class="mini-metric"><small>Sales entries</small><b>'+(state.sales||[]).length+'</b></div><div class="mini-metric"><small>Known gross profit</small><b>'+money(knownProfit)+'</b><small>'+knownCount+' of '+(state.sales||[]).length+' sales with known cost</small></div></div><div class="toolbar"><input class="search-input" id="searchBox" placeholder="Search item or customer..." value="'+escapeHtml(searchTerm)+'"></div>'+(rows?table(['ITEM','QUANTITY','REVENUE','CUSTOMER','PAYMENT','BALANCE DUE','DATE','INVENTORY','GROSS PROFIT'],rows):empty('No sales recorded','Ask BizPilot AI to record completed sales.','Open AI assistant','open-ai'))+'</section>'}
function expensesView(){const rows=state.expenses.slice().reverse().map(e=>'<tr><td>'+escapeHtml(e.title)+'</td><td>'+escapeHtml(e.category)+'</td><td>'+escapeHtml(e.date)+'</td><td><b>'+money(e.amount)+'</b></td><td><button class="text-button" data-delete="expenses" data-id="'+e.id+'">Delete</button></td></tr>').join('');return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Expenses</h3><p class="section-desc">Record operating costs to understand your cash outflow.</p></div><button class="primary-button" data-action="add-expense">＋ Add expense</button></div><div class="metric-strip"><div class="mini-metric"><small>Total recorded expenses</small><b>'+money(state.expenses.reduce((s,e)=>s+Number(e.amount),0))+'</b></div><div class="mini-metric"><small>Expense entries</small><b>'+state.expenses.length+'</b></div><div class="mini-metric"><small>Average entry</small><b>'+money(state.expenses.length?state.expenses.reduce((s,e)=>s+Number(e.amount),0)/state.expenses.length:0)+'</b></div></div>'+(rows?table(['DESCRIPTION','CATEGORY','DATE','AMOUNT','ACTION'],rows):empty('No expenses recorded','Add business costs such as supplies, transport or rent.','Add expense','add-expense'))+'</section>'}
function profitView(){
  const sales=state.sales||[],expenses=state.expenses||[];
  const known=sales.filter(x=>x.grossProfit!==null&&x.grossProfit!==undefined&&x.grossProfit!==''&&Number.isFinite(Number(x.grossProfit)));
  const gross=known.reduce((n,x)=>n+Number(x.grossProfit),0),costs=expenses.reduce((n,x)=>n+Number(x.amount||0),0);
  const result=gross-costs,missing=sales.length-known.length,revenue=sales.reduce((n,x)=>n+Number(x.total||0),0);
  const months=monthlyPerformance();
  const rows=months.map(m=>{
    const ms=sales.filter(x=>String(x.date||'').slice(0,7)===m.key);
    const mk=ms.filter(x=>x.grossProfit!==null&&x.grossProfit!==undefined&&x.grossProfit!==''&&Number.isFinite(Number(x.grossProfit)));
    const mg=mk.reduce((n,x)=>n+Number(x.grossProfit),0);
    const me=expenses.filter(x=>String(x.date||'').slice(0,7)===m.key).reduce((n,x)=>n+Number(x.amount||0),0);
    const complete=mk.length===ms.length;
    return '<tr><td><b>'+m.label+'</b></td><td>'+money(ms.reduce((n,x)=>n+Number(x.total||0),0))+'</td><td>'+(complete?money(mg):'Incomplete')+'</td><td>'+money(me)+'</td><td><b class="'+(mg-me>=0?'profit-positive':'profit-negative')+'">'+(complete?money(mg-me):'Not final')+'</b></td></tr>';
  }).join('');
  const status=!sales.length?'No sales recorded':missing?'Incomplete — add missing unit costs':'All recorded sale costs known';
  return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Profitability at a glance</h3><p class="section-desc">A management estimate from recorded sale costs and operating expenses.</p></div><span class="status '+(missing||!sales.length?'pending':'')+'">'+status+'</span></div><div class="metric-strip"><div class="mini-metric"><small>Recorded sales revenue</small><b>'+money(revenue)+'</b></div><div class="mini-metric"><small>Known gross profit</small><b>'+money(gross)+'</b><small>'+known.length+' of '+sales.length+' sales have known cost</small></div><div class="mini-metric"><small>Operating expenses</small><b>'+money(costs)+'</b></div></div><div class="profit-result"><div><small>Recorded operating result</small><b class="'+(result>=0?'profit-positive':'profit-negative')+'">'+money(result)+'</b><p>'+(result>=0?'Positive based on costs recorded so far.':'Negative based on costs recorded so far.')+'</p></div><span class="status '+(missing?'pending':'')+'">'+(missing?'Estimate only':'Recorded costs complete')+'</span></div>'+(missing?'<p class="profit-warning">This is not a final profit figure. '+missing+' sale(s) are missing a known unit cost, so their gross profit is not included. Add the correct unit cost to each sale or product.</p>':'')+'<p class="muted profit-note">Calculation: known gross profit from itemised sales minus recorded operating expenses. Stock purchases are not subtracted again because inventory cost should be recognised when goods are sold. Completed orders remain separate to avoid double counting. This is not a full statutory profit-and-loss statement and excludes unrecorded costs, tax and other adjustments.</p></section><section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Monthly profit &amp; loss</h3><p class="section-desc">Last six calendar months.</p></div></div>'+table(['MONTH','SALES','KNOWN GROSS PROFIT','OPERATING EXPENSES','RECORDED RESULT'],rows)+'</section>';
}
function reportsView(){const orderRevenue=state.orders.filter(o=>o.status==='Completed').reduce((n,o)=>n+Number(o.total||0),0),salesRevenue=(state.sales||[]).reduce((n,x)=>n+Number(x.total||0),0),purchaseSpend=(state.purchases||[]).reduce((n,x)=>n+Number(x.total||0),0),supplierPayables=(state.purchases||[]).filter(x=>x.balanceDue!=null).reduce((n,x)=>n+Number(x.balanceDue),0),customerReceivables=(state.sales||[]).filter(x=>x.balanceDue!=null).reduce((n,x)=>n+Number(x.balanceDue),0),expenses=state.expenses.reduce((n,e)=>n+Number(e.amount||0),0),knownSales=(state.sales||[]).filter(x=>Number.isFinite(Number(x.grossProfit))),knownGross=knownSales.reduce((n,x)=>n+Number(x.grossProfit),0),pending=state.orders.filter(o=>o.status==='Pending').length;return '<div class="metric-strip"><div class="mini-metric"><small>Sales revenue</small><b>'+money(salesRevenue)+'</b></div><div class="mini-metric"><small>Stock purchases</small><b>'+money(purchaseSpend)+'</b></div><div class="mini-metric"><small>Operating expenses</small><b>'+money(expenses)+'</b></div></div><section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Business summary</h3><p class="section-desc">Sales, stock purchases and operating expenses are reported separately.</p></div><button class="secondary-button" id="exportCsv">Download orders CSV</button></div>'+table(['MEASURE','VALUE'],[['Products',state.products.length],['Orders',state.orders.length],['Pending orders',pending],['Completed order value',money(orderRevenue)],['Recorded sales revenue',money(salesRevenue)],['Purchase records',(state.purchases||[]).length],['Stock purchase spend',money(purchaseSpend)],['Known supplier balances due',money(supplierPayables)],['Known customer balances due',money(customerReceivables)],['Operating expense entries',state.expenses.length],['Operating expenses',money(expenses)],['Known gross profit from sales only',money(knownGross)],['Sales with known unit cost',knownSales.length+' of '+(state.sales||[]).length]].map(x=>'<tr><td>'+x[0]+'</td><td><b>'+x[1]+'</b></td></tr>').join(''))+'<p class="muted" style="font-size:10px;margin:14px 0 0">Gross profit is shown only for sales with known unit cost. Balances marked Unknown are excluded from known payable/receivable totals. This summary does not calculate net profit, taxes or a full accounting statement. Completed orders are shown separately from itemised sales to avoid double counting.</p></section>'}function settingsView(){return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Workspace settings</h3><p class="section-desc">Basic preferences for your signed-in business workspace.</p></div><button class="secondary-button" data-view="owner">Business owner profile →</button></div><div class="field" style="max-width:420px;margin-bottom:18px"><label>Business name</label><input id="businessName" value="'+escapeHtml(state.businessName||'My business')+'" maxlength="70"></div><div class="field" style="max-width:420px;margin-bottom:18px"><label>Default currency</label><input value="NGN — Nigerian Naira" disabled></div><button class="primary-button" id="saveSettings">Save settings</button><hr style="border:0;border-top:1px solid var(--line);margin:25px 0"><h3 class="section-title">Workspace data</h3><p class="section-desc" style="margin-bottom:14px">Export your cloud workspace records or clear business records. AI activity history is retained. Clearing business records cannot be undone.</p><button class="secondary-button" id="exportData">Export backup (JSON)</button> <button class="secondary-button" id="clearData" style="color:#bd5555">Clear all business records</button><p class="muted" style="font-size:10px;margin-top:20px">Email sign-in and the workspace database are connected. Staff permissions, a live storefront, payment processing and automated server-side backups are not enabled.</p></section>'}
function ownerView(){const o=state.owner||initialState.owner;const fields=[['fullName','Full name','Your name','text'],['email','Email address','name@example.com','email'],['phone','Phone number','+234...','tel'],['jobTitle','Role / position','Business owner','text'],['businessType','Business type','Retail, services, consulting...','text'],['businessAddress','Business address','Street, city or region','text'],['country','Country','Nigeria','text'],['website','Business website','https://...','url']];return '<section class="panel page-panel"><div class="panel-head"><div><h3 class="section-title">Owner profile</h3><p class="section-desc">Keep the owner and business contact information together.</p></div><span class="status">OWNER</span></div><form id="ownerProfileForm"><div class="form-grid">'+fields.map(f=>'<div class="field"><label for="owner_'+f[0]+'">'+f[1]+'</label><input id="owner_'+f[0]+'" name="'+f[0]+'" type="'+f[3]+'" placeholder="'+f[2]+'" value="'+escapeHtml(o[f[0]]||'')+'" maxlength="160"></div>').join('')+'<div class="field full"><label for="owner_description">About this business</label><textarea id="owner_description" name="description" rows="4" maxlength="1000" placeholder="Describe what your business does, who it serves and its main products or services.">'+escapeHtml(o.description||'')+'</textarea></div></div><div class="modal-actions" style="justify-content:flex-start"><button class="primary-button" type="submit">Save owner profile</button><button class="secondary-button" type="button" data-view="settings">Back to settings</button></div></form></section><section class="panel page-panel"><h3 class="section-title">Owner access and account status</h3><p class="section-desc">Email sign-in and cloud workspace sync are connected. Role-based owner and staff permissions and identity verification are not yet implemented. Profile details are stored in this workspace but do not independently verify account ownership.</p></section>'}
function render(){const root=$('#viewRoot');const owner=state.owner||initialState.owner;const ownerName=owner.fullName||'Business owner';$('#ownerSidebarName').textContent=ownerName;$('#ownerSidebarRole').textContent=owner.jobTitle||'Owner profile';$('#ownerAvatar').textContent=(ownerName.trim()[0]||'U').toUpperCase();root.innerHTML=({overview,products:productsView,orders:ordersView,purchases:purchasesView,sales:salesView,customers:customersView,expenses:expensesView,reports:reportsView,profit:profitView,settings:settingsView,owner:ownerView}[currentView]||overview)()}
function fieldsFor(type){const commonDate='<div class="field"><label>Date</label><input name="date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></div>';const configs={product:[['name','Product or service name','text',true],['category','Category','text',false],['unit','Stock unit (e.g. bag, carton, piece)','text',true],['price','Selling price (NGN)','number',true],['costPrice','Known unit cost (NGN)','number',false],['stock','Stock quantity','number',true]],order:[['customer','Customer name','text',true],['total','Order total (NGN)','number',true],['status','Order status','select',true]],expense:[['title','Expense description','text',true],['category','Category','text',true],['amount','Amount (NGN)','number',true]],};let a=configs[type]||[];return a.map(([n,l,t,r])=>'<div class="field '+(n==='name'||n==='customer'||n==='title'?'full':'')+'"><label>'+l+'</label>'+(t==='select'?'<select name="'+n+'"><option>Pending</option><option>Processing</option><option>Completed</option><option>Cancelled</option></select>':'<input name="'+n+'" type="'+t+'" '+(t==='number'?'min="0" step="1"':'')+' '+(r?'required':'')+' placeholder="'+l+'">')+'</div>').join('')+(type==='order'?commonDate:type==='expense'?commonDate:'')}
let activeFormType='';
function openForm(type){activeFormType=type;const labels={product:'Add product',order:'Record order',expense:'Add expense'};$('#dialogTitle').textContent=labels[type];$('#dialogFields').innerHTML=fieldsFor(type);$('#itemDialog').showModal()}
function handleSave(e){const form=$('#itemForm');if(e.submitter&&e.submitter.value==='cancel'){e.preventDefault();$('#itemDialog').close('cancel');form.reset();activeFormType='';return}e.preventDefault();const data=Object.fromEntries(new FormData(form).entries());if(!form.reportValidity())return;const id=Date.now().toString(36);if(activeFormType==='product'){if(Number(data.price)<0||Number(data.stock)<0)return notify('Price and stock cannot be negative.');state.products.push({...data,id,unit:String(data.unit||'').trim(),price:Number(data.price),costPrice:data.costPrice===''?null:Number(data.costPrice),stock:Number(data.stock)})}if(activeFormType==='order'){if(Number(data.total)<0)return notify('Order total cannot be negative.');state.orders.push({...data,id,total:Number(data.total),date:data.date||new Date().toISOString().slice(0,10)})}if(activeFormType==='expense'){if(Number(data.amount)<=0)return notify('Enter an expense greater than zero.');state.expenses.push({...data,id,amount:Number(data.amount),date:data.date||new Date().toISOString().slice(0,10)})}saveState();$('#itemDialog').close();form.reset();render();notify('Saved successfully.')}
function exportFile(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
document.addEventListener('click',e=>{const nav=e.target.closest('[data-view]');if(nav){setView(nav.dataset.view);return}const action=e.target.closest('[data-action]');if(action){e.preventDefault();const name=action.dataset.action;if(name==='open-ai'){const launch=document.getElementById('aiAssistantLaunch');if(!cloudReady||!auth.currentUser){notify('Sign in to open the AI Assistant.');return}if(launch){launch.click()}else{notify('The AI Assistant is not available. Please refresh BizPilot.')}return}const type=name.replace('add-','');if(['product','order','expense'].includes(type)){const dialog=document.getElementById('itemDialog');if(!cloudReady||!auth.currentUser){notify('Sign in to manage your business records.');return}if(dialog&&typeof dialog.showModal==='function'){openForm(type)}else{notify('The form is not available. Please refresh BizPilot.')}return}notify('This action is not available yet.');return}const del=e.target.closest('[data-delete]');if(del){const key=del.dataset.delete,id=del.dataset.id;if(confirm('Delete this record?')){state[key]=state[key].filter(x=>x.id!==id);saveState();render();notify('Record deleted.')}}});
document.addEventListener('input',e=>{if(e.target.id==='searchBox'){const pos=e.target.selectionStart;searchTerm=e.target.value.toLowerCase();render();const box=$('#searchBox');box?.focus();box?.setSelectionRange(pos,pos)}});
document.addEventListener('change',e=>{if(e.target.dataset.status){const item=state.orders.find(o=>o.id===e.target.dataset.status);if(item){item.status=e.target.value;saveState();render();notify('Order status updated.')}}});
$('#itemForm').addEventListener('submit',handleSave);$('#itemDialog').addEventListener('click',e=>{if(e.target===$('#itemDialog')){$('#itemDialog').close('cancel');$('#itemForm').reset();activeFormType='';}});$('#itemDialog').addEventListener('close',()=>{activeFormType='';});$('#addPrimary').addEventListener('click',()=>openForm(currentView==='orders'?'order':currentView==='customers'?'order':currentView==='expenses'?'expense':'product'));const sidebar=$('#sidebar'),sidebarBackdrop=$('#sidebarBackdrop'),mobileMenu=$('#mobileMenu'),sidebarClose=$('#sidebarClose');
function closeSidebar(){sidebar.classList.remove('open');mobileMenu.setAttribute('aria-expanded','false');mobileMenu.setAttribute('aria-label','Open menu')}
function openSidebar(){sidebar.classList.add('open');mobileMenu.setAttribute('aria-expanded','true');mobileMenu.setAttribute('aria-label','Close menu')}
mobileMenu.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();sidebar.classList.contains('open')?closeSidebar():openSidebar()});
sidebarClose.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();closeSidebar()});
sidebarBackdrop.addEventListener('click',closeSidebar);
// Fallback outside-tap handler: closes even if a mobile browser misses the backdrop click.
document.addEventListener('pointerdown',e=>{if(sidebar.classList.contains('open')&&!sidebar.contains(e.target)&&!mobileMenu.contains(e.target))closeSidebar()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar()});
let touchStartX=null;
sidebar.addEventListener('touchstart',e=>{touchStartX=e.changedTouches[0].clientX},{passive:true});
sidebar.addEventListener('touchend',e=>{if(touchStartX!==null&&touchStartX-e.changedTouches[0].clientX>65)closeSidebar();touchStartX=null},{passive:true});
$('#themeToggle').addEventListener('click',()=>{document.body.classList.toggle('dark');localStorage.setItem('bizpilot_dark',document.body.classList.contains('dark')?'1':'0')});if(localStorage.getItem('bizpilot_dark')==='1')document.body.classList.add('dark');$('#quickGuide').addEventListener('click',()=>notify('Start by adding a product, then record an order or expense.'));$('#viewRoot').addEventListener('click',e=>{if(e.target.id==='exportCsv'){const rows=[['Order ID','Customer','Date','Total','Status'],...state.orders.map(o=>[o.id,o.customer,o.date,o.total,o.status])];exportFile('bizpilot-orders.csv',rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\n'),'text/csv')}});
$('#viewRoot').addEventListener('submit',e=>{if(e.target.id!=='ownerProfileForm')return;e.preventDefault();const form=new FormData(e.target);const owner={...(state.owner||initialState.owner)};for(const key of Object.keys(initialState.owner))owner[key]=String(form.get(key)||'').trim();state.owner=owner;saveState();render();notify('Business owner profile saved to your workspace.');});
$('#viewRoot').addEventListener('click',e=>{if(e.target.id==='saveSettings'){const n=$('#businessName').value.trim();if(!n)return notify('Enter a business name.');state.businessName=n;saveState();notify('Business name saved to your workspace.');}if(e.target.id==='exportData')exportFile('bizpilot-backup.json',JSON.stringify(state,null,2),'application/json');if(e.target.id==='clearData'&&confirm('Permanently clear all business records in this cloud workspace? AI activity history will be retained.')){state={...initialState};saveState();render();notify('Business records cleared from your workspace.')}});
// Interactive showcase: drag or swipe to any image; autoplay resumes from the selected image.
let showcaseDrag = null;
let showcaseResumeTimer = null;
const showcaseRoot = $('#viewRoot');
showcaseRoot.addEventListener('pointerdown', e => {
  const win = e.target.closest('.showcase-window');
  if (!win || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const track = win.querySelector('.showcase-track');
  if (!track) return;
  if (showcaseResumeTimer) clearTimeout(showcaseResumeTimer);
  const computed = getComputedStyle(track).transform;
  let currentX = 0;
  if (computed && computed !== 'none') {
    try { currentX = new DOMMatrixReadOnly(computed).m41; }
    catch (_) { const values = computed.match(/matrix\(([^)]+)\)/); if (values) currentX = Number(values[1].split(',')[4]) || 0; }
  }
  const slideWidth = Math.max(1, win.getBoundingClientRect().width);
  track.style.animation = 'none';
  track.style.transition = 'none';
  track.style.transform = `translate3d(${currentX}px,0,0)`;
  void track.offsetWidth;
  showcaseDrag = { win, track, pointerId: e.pointerId, startX: e.clientX, startPosition: currentX, currentX, slideWidth };
  win.classList.add('is-dragging');
  try { win.setPointerCapture(e.pointerId); } catch (_) {}
  e.preventDefault();
});
showcaseRoot.addEventListener('pointermove', e => {
  const d = showcaseDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  const delta = e.clientX - d.startX;
  d.currentX = Math.max(-d.slideWidth * 5, Math.min(0, d.startPosition + delta));
  d.track.style.transform = `translate3d(${d.currentX}px,0,0)`;
  if (Math.abs(delta) > 3) e.preventDefault();
});
function finishShowcaseDrag(e) {
  const d = showcaseDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  showcaseDrag = null;
  d.win.classList.remove('is-dragging');
  let slide = Math.round(-d.currentX / d.slideWidth);
  if (slide >= 5) slide = 0;
  slide = Math.max(0, Math.min(4, slide));
  d.track.style.transition = 'transform 280ms cubic-bezier(.2,.75,.25,1)';
  d.track.style.transform = `translate3d(${-slide * d.slideWidth}px,0,0)`;
  showcaseResumeTimer = window.setTimeout(() => {
    if (!d.track.isConnected) return;
    d.track.style.transition = '';
    d.track.style.animation = 'showcase-slideshow 24s ease-in-out infinite';
    d.track.style.animationDelay = slide ? `-${slide * 4.8}s` : '0s';
    d.track.style.transform = '';
    showcaseResumeTimer = null;
  }, 320);
}
showcaseRoot.addEventListener('pointerup', finishShowcaseDrag);
showcaseRoot.addEventListener('pointercancel', finishShowcaseDrag);
showcaseRoot.addEventListener('lostpointercapture', finishShowcaseDrag);
showcaseRoot.addEventListener('dragstart', e => { if (e.target.closest('.showcase-window')) e.preventDefault(); });
// BizPilot authentication: registration, sign-in and email verification.
const authGate=$('#authGate'),authForm=$('#authForm'),authMessage=$('#authMessage');
const authHeading=$('#authHeading'),authIntro=$('#authIntro'),authLoading=$('#authLoading');
const authSubmit=$('#authSubmit'),authModeToggle=$('#authModeToggle'),authNameField=$('#authNameField');
const authEmail=$('#authEmail'),authPassword=$('#authPassword'),authName=$('#authName');
const verificationPanel=$('#verificationPanel'),verificationMessage=$('#verificationMessage');
const resendVerification=$('#resendVerification'),checkVerification=$('#checkVerification');
const verificationSignOut=$('#verificationSignOut');
// Use Firebase's standard hosted email-action handler. A custom continue URL is
// optional and was triggering auth/unauthorized-continue-uri for this project.
// Users return to BizPilot after Firebase confirms the single-use verification link.
let authTransition=0,authBusy=false;

function authErrorMessage(error){
  const messages={
    'auth/email-already-in-use':'This email already has a BizPilot account. Sign in instead.',
    'auth/invalid-email':'Enter a valid email address.',
    'auth/weak-password':'Choose a password with at least 6 characters.',
    'auth/invalid-credential':'Email or password is incorrect.',
    'auth/user-not-found':'No BizPilot account was found for that email.',
    'auth/wrong-password':'Email or password is incorrect.',
    'auth/too-many-requests':'Firebase has temporarily limited attempts. Wait a little and try again.',
    'auth/network-request-failed':'Connection problem. Check your internet and try again.',
    'auth/operation-not-allowed':'Email/password registration is not enabled for this Firebase project.'
  };
  return messages[error?.code]||error?.message||'Something went wrong. Please try again.';
}
function setAuthMode(mode){
  authMode=mode;
  authHeading.textContent=mode==='login'?'Sign in to BizPilot':'Create your BizPilot account';
  authIntro.textContent=mode==='login'?'Sign in to access your business records securely across devices.':'Create an account to keep your business records securely across devices.';
  authSubmit.textContent=mode==='login'?'Sign in':'Create account';
  authModeToggle.textContent=mode==='login'?'New to BizPilot? Create an account':'Already have an account? Sign in';
  authNameField.hidden=mode==='login';
  authName.required=mode==='register';
  authPassword.autocomplete=mode==='login'?'current-password':'new-password';
  authMessage.textContent='';
  authLoading.hidden=true;
  authForm.hidden=false;
  verificationPanel.hidden=true;
}
function showVerification(user,message){
  authHeading.textContent='Verify your email address';
  authIntro.textContent='One confirmation is required before your BizPilot workspace can open.';
  authForm.hidden=true;
  authLoading.hidden=true;
  verificationPanel.hidden=false;
  verificationMessage.textContent=message||('A verification email was sent to '+(user?.email||'your email address')+'. Open the newest email, confirm your address, then return here and tap “I have verified my email”.');
}
authModeToggle.addEventListener('click',()=>setAuthMode(authMode==='login'?'register':'login'));

authForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if(authBusy)return;
  const email=authEmail.value.trim().toLowerCase();
  const password=authPassword.value;
  const fullName=authName.value.trim();
  if(authMode==='register'&&fullName.length<2){authMessage.textContent='Enter your full name (at least 2 characters).';authName.focus();return;}
  if(!email){authMessage.textContent='Enter your email address.';authEmail.focus();return;}
  if(password.length<6){authMessage.textContent='Your password must contain at least 6 characters.';authPassword.focus();return;}
  authBusy=true;authSubmit.disabled=true;authModeToggle.disabled=true;
  authMessage.textContent=authMode==='register'?'Creating your secure account…':'Signing in securely…';
  try{
    if(authMode==='register'){
      const credential=await createUserWithEmailAndPassword(auth,email,password);
      try{await updateProfile(credential.user,{displayName:fullName});}catch(profileError){console.warn('Profile name could not be saved yet:',profileError);}
      let registrationNotice='Your BizPilot account has been created. A verification email has been sent to '+email+'. Open the newest email, confirm your address, then sign in.';
      try{
        await sendEmailVerification(credential.user, emailVerificationSettings);
      }catch(sendError){
        registrationNotice='Your account was created, but Firebase could not send the verification email: '+authErrorMessage(sendError)+' Sign in and use Resend verification email.';
      }
      // Match the stable AgentCoPilot flow: end the new session after registration.
      // The user signs in after confirming the address; unverified sign-ins are
      // still caught by the auth-state listener and shown the verification panel.
      await signOut(auth);
      setAuthMode('login');
      authEmail.value=email;
      authMessage.textContent=registrationNotice;
    }else{
      await signInWithEmailAndPassword(auth,email,password);
    }
  }catch(error){authMessage.textContent=authErrorMessage(error);}
  finally{authBusy=false;authSubmit.disabled=false;authModeToggle.disabled=false;}
});

async function loadUserWorkspace(user){
  cloudReady=false;
  const workspaceRef=doc(db,'users',user.uid,'workspace','main');
  const snapshot=await getDoc(workspaceRef);
  if(snapshot.exists()){
    const cloudData=snapshot.data();delete cloudData.updatedAt;
    state={...initialState,...cloudData,owner:{...initialState.owner,...(cloudData.owner||{})}};
    if(!state.owner.fullName&&user.displayName)state.owner.fullName=user.displayName;
    if(!state.owner.email&&user.email)state.owner.email=user.email;
  }else{
    state={...initialState,owner:{...initialState.owner,fullName:user.displayName||'',email:user.email||''}};
    await setDoc(workspaceRef,{...state,updatedAt:serverTimestamp()});
  }
  // Keep the Firebase Auth profile and the workspace owner profile aligned without
  // replacing any existing business records.
  if(!state.owner.fullName&&user.displayName)state.owner.fullName=user.displayName;
  if(!state.owner.email&&user.email)state.owner.email=user.email;
  await setDoc(workspaceRef,{owner:state.owner,updatedAt:serverTimestamp()},{merge:true});
  localStorage.setItem(STORE_KEY,JSON.stringify(state));
  cloudReady=true;setView(currentView||'overview');
}

resendVerification.addEventListener('click',async()=>{
  const user=auth.currentUser;
  if(!user){verificationMessage.textContent='Your sign-in session has ended. Sign in again to continue.';return;}
  if(resendVerification.disabled)return;
  resendVerification.disabled=true;
  verificationMessage.textContent='Checking your account status…';
  try{
    await reload(user);
    if(auth.currentUser.emailVerified){verificationMessage.textContent='Your email is already verified. Opening your workspace…';await openVerifiedWorkspace(auth.currentUser);return;}
    await sendEmailVerification(auth.currentUser, emailVerificationSettings);
    verificationMessage.textContent='A new verification email has been sent to '+(auth.currentUser.email||'your email address')+'. Use only the newest email. Older links may no longer work.';
  }catch(error){verificationMessage.textContent=authErrorMessage(error);}
  finally{resendVerification.disabled=false;}
});
async function openVerifiedWorkspace(user){
  verificationPanel.hidden=true;authForm.hidden=true;authLoading.hidden=false;
  authLoading.textContent='Email verified. Opening your workspace…';
  await loadUserWorkspace(user);
  authGate.hidden=true;notify('Your email is verified. Welcome to BizPilot.');
}
checkVerification.addEventListener('click',async()=>{
  const user=auth.currentUser;if(!user)return;
  checkVerification.disabled=true;verificationMessage.textContent='Refreshing your verification status…';
  try{
    await reload(user);
    if(auth.currentUser.emailVerified)await openVerifiedWorkspace(auth.currentUser);
    else verificationMessage.textContent='Your email is not verified yet. Open the latest verification email, complete the link, then try again.';
  }catch(error){verificationMessage.textContent='We could not refresh your account status: '+authErrorMessage(error);}
  finally{checkVerification.disabled=false;}
});
verificationSignOut.addEventListener('click',async()=>{
  try{await signOut(auth);setAuthMode('login');}catch(error){verificationMessage.textContent=authErrorMessage(error);}
});
$('#signOutButton').addEventListener('click',async()=>{try{await signOut(auth);}catch(error){notify('Could not sign out: '+authErrorMessage(error));}});

onAuthStateChanged(auth,async user=>{
  const transition=++authTransition;
  cloudReady=false;authGate.hidden=false;authForm.hidden=true;verificationPanel.hidden=true;
  authLoading.hidden=false;authLoading.textContent='Checking your secure session…';
  if(!user){authLoading.hidden=true;setAuthMode('login');return;}
  if(!user.emailVerified){showVerification(user);return;}
  authLoading.hidden=false;authLoading.textContent='Restoring your business workspace…';
  try{
    await loadUserWorkspace(user);
    if(transition!==authTransition)return;
    authGate.hidden=true;notify('Signed in. Your workspace is connected to Firebase.');
  }catch(error){
    if(transition!==authTransition)return;
    authLoading.hidden=false;
    authLoading.textContent='Your account is signed in, but the workspace could not be loaded: '+authErrorMessage(error)+' Refresh and try again.';
  }
},error=>{
  cloudReady=false;authGate.hidden=false;authLoading.hidden=true;verificationPanel.hidden=true;
  setAuthMode('login');authMessage.textContent='Could not check your sign-in session: '+authErrorMessage(error);
});

setView('overview');
initBizPilotAssistant({firebaseApp,auth,db,getState:()=>state,setState:next=>{state=next;},isCloudReady:()=>cloudReady,persistLocalState:()=>localStorage.setItem(STORE_KEY,JSON.stringify(state)),render,notify,money});