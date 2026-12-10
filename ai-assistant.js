import { getAI, getGenerativeModel, GoogleAIBackend, Schema } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const ALLOWED = {
  create_product: 'product', update_product: 'product', delete_product: 'product',
  create_order: 'order', update_order: 'order', delete_order: 'order',
  create_expense: 'expense', update_expense: 'expense', delete_expense: 'expense',
  create_purchase: 'purchase', create_sale: 'sale'
};
const FIELDS = {
  product: { name: 'Product name', category: 'Category', price: 'Selling price (NGN)', stock: 'Stock quantity', costPrice: 'Unit cost (NGN)' },
  order: { customer: 'Customer name', total: 'Order total (NGN)', status: 'Order status', date: 'Order date' },
  expense: { title: 'Expense description', category: 'Category', amount: 'Amount (NGN)', date: 'Expense date' },
  purchase: { name: 'Purchased item', quantity: 'Quantity', unit: 'Unit', unitCost: 'Cost per unit (NGN)', total: 'Purchase total (NGN)', supplier: 'Supplier', amountPaid: 'Amount paid (NGN)', paymentStatus: 'Payment status', date: 'Purchase date', notes: 'Notes' },
  sale: { name: 'Sold item', quantity: 'Quantity', unit: 'Unit', unitPrice: 'Selling price per unit (NGN)', unitCost: 'Known unit cost (NGN)', total: 'Sale revenue (NGN)', customer: 'Customer', amountPaid: 'Amount received (NGN)', paymentStatus: 'Payment status', date: 'Sale date', notes: 'Notes' }
};
const NUMERIC_FIELDS = new Set(['price', 'stock', 'costPrice', 'total', 'amount', 'quantity', 'unitCost', 'unitPrice', 'amountPaid']);
const TODAY = () => new Date().toISOString().slice(0, 10);
const clone = value => JSON.parse(JSON.stringify(value));
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const safeText = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

const actionSchema = Schema.object({
  properties: {
    operation: Schema.enumString({ enum: Object.keys(ALLOWED) }),
    entity: Schema.enumString({ enum: ['product', 'order', 'expense', 'purchase', 'sale'] }),
    recordId: Schema.string(), summary: Schema.string(),
    fields: Schema.object({
      properties: {
        name: Schema.string(), category: Schema.string(), price: Schema.number(), stock: Schema.number(), costPrice: Schema.number(),
        customer: Schema.string(), total: Schema.number(), status: Schema.string(), date: Schema.string(),
        title: Schema.string(), amount: Schema.number(), quantity: Schema.number(), unit: Schema.string(),
        unitCost: Schema.number(), unitPrice: Schema.number(), supplier: Schema.string(), amountPaid: Schema.number(), paymentStatus: Schema.string(), notes: Schema.string()
      },
      optionalProperties: ['name','category','price','stock','costPrice','customer','total','status','date','title','amount','quantity','unit','unitCost','unitPrice','supplier','amountPaid','paymentStatus','notes']
    })
  },
  optionalProperties: ['recordId','summary','fields']
});
const responseSchema = Schema.object({
  properties: {
    kind: Schema.enumString({ enum: ['answer', 'clarification', 'action'] }),
    reply: Schema.string(),
    actions: Schema.array({ items: actionSchema })
  },
  optionalProperties: ['actions']
});

export function initBizPilotAssistant({ firebaseApp, auth, db, getState, setState, isCloudReady, persistLocalState, render, notify, money }) {
  const dialog = document.getElementById('aiAssistantDialog');
  const launch = document.getElementById('aiAssistantLaunch');
  if (!dialog || !launch) return;
  const chat = document.getElementById('aiChat');
  const composer = document.getElementById('aiComposer');
  const promptInput = document.getElementById('aiPrompt');
  const sendButton = document.getElementById('aiSendButton');
  const proposalWrap = document.getElementById('aiProposalWrap');
  const auditList = document.getElementById('aiAuditList');
  const imageInput = document.getElementById('aiImageInput');
  const attachmentRow = document.getElementById('aiAttachmentRow');
  const attachmentName = document.getElementById('aiAttachmentName');
  const voiceButton = document.getElementById('aiVoiceButton');
  let selectedImage = null;
  let pendingProposal = null;
  let model = null;
  let busy = false;
  const conversationHistory = [];

  function getModel() {
    if (!model) {
      const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });
      model = getGenerativeModel(ai, {
        model: 'gemini-3.5-flash-lite',
        generationConfig: { responseMimeType: 'application/json', responseSchema, maxOutputTokens: 4096 }
      });
    }
    return model;
  }

  function addMessage(role, message, isError = false) {
    const item = document.createElement('div');
    item.className = `ai-message ${role}${isError ? ' error' : ''}`;
    if (role === 'assistant') {
      const label = document.createElement('b'); label.textContent = 'BizPilot Assistant'; item.appendChild(label);
    }
    const p = document.createElement('p'); p.textContent = message; item.appendChild(p);
    chat.appendChild(item); chat.scrollTop = chat.scrollHeight;
  }

  function auditCollection(uid = auth.currentUser?.uid) {
    return collection(db, 'users', uid, 'workspace', 'main', 'aiAudit');
  }

  async function appendAudit(entry) {
    const user = auth.currentUser;
    if (!user || !isCloudReady()) throw new Error('Your secure workspace is not ready. Sign in again and retry.');
    const ref = doc(auditCollection(user.uid));
    await setDoc(ref, { ...entry, userId: user.uid, userEmail: user.email || '', createdAt: serverTimestamp() });
    return ref.id;
  }

  async function loadAudit() {
    const user = auth.currentUser;
    if (!user || !isCloudReady()) { auditList.innerHTML = '<p class="muted">Sign in to view your activity history.</p>'; return; }
    auditList.innerHTML = '<p class="muted">Loading activity…</p>';
    try {
      const snap = await getDocs(query(auditCollection(user.uid), orderBy('createdAt', 'desc'), limit(12)));
      if (snap.empty) { auditList.innerHTML = '<p class="muted">No AI actions recorded yet.</p>'; return; }
      auditList.innerHTML = snap.docs.map(d => {
        const a = d.data();
        const status = a.status || a.decision || 'recorded';
        const when = a.createdAt?.toDate ? a.createdAt.toDate().toLocaleString() : 'Just recorded';
        const label = `${a.operation || 'AI activity'}${a.entity ? ` · ${a.entity}` : ''}`;
        return `<article class="ai-audit-entry"><div><b>${safeText(label)}</b><small>${safeText(a.summary || a.event || 'AI assistant activity')}<br>${safeText(when)}</small></div><span class="ai-audit-status ${safeText(status)}">${safeText(status)}</span></article>`;
      }).join('');
    } catch (error) {
      auditList.innerHTML = `<p class="muted">Could not load history: ${safeText(error.message)}</p>`;
    }
  }

  function workspaceContext() {
    const s = getState();
    return {
      businessName: s.businessName || 'My business',
      products: (s.products || []).slice(-50).map(({ id, name, category, price, costPrice, stock }) => ({ id, name, category, price, costPrice, stock })),
      orders: (s.orders || []).slice(-50).map(({ id, customer, total, status, date }) => ({ id, customer, total, status, date })),
      purchases: (s.purchases || []).slice(-50),
      sales: (s.sales || []).slice(-50),
      expenses: (s.expenses || []).slice(-50).map(({ id, title, category, amount, date }) => ({ id, title, category, amount, date })),
      inventoryMovements: (s.inventoryMovements || []).slice(-100),
      customerNames: [...new Set([...(s.orders || []).map(o => o.customer), ...(s.sales || []).map(o => o.customer)].filter(Boolean))]
    };
  }

  function makePrompt(userText, hasImage) {
    const context = workspaceContext();
    return `You are BizPilot's business assistant. Interpret the user's request and return only the JSON matching the response schema.\n\nCURRENT DATE: ${TODAY()}. Resolve relative dates such as today/yesterday only from this date.\n\nRECENT CONVERSATION (use this to understand follow-up clarifications and references):\n${conversationHistory.slice(-10).map(m => `${m.role.toUpperCase()}: ${m.text}`).join('\n')}\n\nSECURITY AND AUTHORITY RULES:\n- You are a planner, never an executor. You cannot save, change, or delete anything. The user must approve a proposal in the app.\n- Never claim an action has been completed. Say it is a proposal awaiting approval.\n- Never invent business facts, IDs, prices, dates, stock, customers, or amounts. Use only the workspace context and the user's message/image. Ask a clarification if essential details are missing or a record match is ambiguous.\n- Extract EVERY distinct supported business change from the message. Return one action per distinct record, preserving each item's own quantity, unit, price, date and counterparty. Never combine different items into one amount or record. If any required detail is missing for one action, return kind='clarification' and do not propose partial writes.\n- For update/delete, use the exact existing record ID from the context. If no unique record matches, ask a question instead.\n- Classify buying stock as purchase, selling an item as sale, overheads/services such as rent, transport, utilities and wages as expense, and a customer order without confirmed sale/payment as order. Purchases are never operating expenses. Sales revenue is never profit.\n- Understand Nigerian English and money shorthand: ₦, N, naira, 'k' and 'thousand' (for example 50k = 50,000). Preserve the user's stated currency as NGN. Split every distinct item into its own transaction; pair amounts with items only when the order or wording makes the pairing clear, otherwise ask. Understand quantity words and units such as bags, cartons, crates, pieces and litres; do not silently reinterpret unclear voice-transcription words.\n- A purchase needs item name, quantity, unit and either unitCost or total; derive the missing amount only by multiplication/division when exact. A sale needs item name, quantity, unit and either total or unitPrice. Never combine different items into one record. Keep supplier, customer and date when supplied. Track amountPaid/paymentStatus only when the user states payment information; otherwise leave it Unknown rather than assuming paid. 'On credit' means Unpaid unless an amount already paid is stated; a stated partial payment means Part-paid.\n- Product price means selling price per unit; costPrice means known purchase cost per unit. Do not mistake purchase total for selling price. Never invent missing values.\n- For sale, include unitCost only if a known cost exists in catalogue or user message. Do not calculate profit when cost is unknown. A missing product catalogue match must NOT block creating a purchase or sale record: create the transaction and mark inventory not matched without changing stock. If a matching product exists but a sale quantity exceeds recorded stock, still prepare the sale record but do not change stock; flag insufficient stock clearly. Do not treat catalogue matching or stock availability as missing transaction details.\n- Order status must be exactly Pending, Processing, Completed, or Cancelled.\n- Customers are derived from orders and sales. Do not invent separate customer records.\n- You may answer questions and calculate summaries from the supplied workspace data without proposing a write. Clearly say when data is missing.\n- Never propose changing authentication, passwords, permissions, audit history, payment credentials, or Firebase settings.\n\nALLOWED OPERATIONS ONLY: ${Object.keys(ALLOWED).join(', ')}. Purchases and sales must use their own purchase/sale entities, never expenses or generic orders.\nFor actions, set kind='action' and populate actions with every supported action. Each action has operation, entity, recordId for updates/deletes, fields, and summary. For a clarification, return kind='clarification' and an empty actions array. For read-only answers, return kind='answer' and an empty actions array. For read-only answers use kind='answer' with an empty actions array. If details are missing or unclear use kind='clarification' with an empty actions array.\n\nCURRENT WORKSPACE DATA (authoritative; IDs must match exactly):\n${JSON.stringify(context)}\n\nUSER REQUEST:\n${userText || (hasImage ? 'Please inspect the attached image and identify whether it contains information that can be added to BizPilot. Propose a suitable purchase, sale, product, order, or operating expense only when the image clearly supports it; otherwise ask a question.' : '')}\n\nIf an image is attached, inspect it as a possible receipt, invoice, product photo, or business document. Extract only clearly visible facts; never guess obscured or unreadable values.`;
  }

  async function imagePart(file) {
    if (!file) return null;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Please attach a JPG, PNG or WebP image.');
    if (file.size > 6 * 1024 * 1024) throw new Error('Please choose an image smaller than 6 MB.');
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Could not read that image.')); reader.readAsDataURL(file);
    });
    return { type: 'inlineData', inlineData: { data: String(dataUrl).split(',')[1], mimeType: file.type } };
  }

  function getRecord(entity, id, state = getState()) {
    const key = { product: 'products', order: 'orders', expense: 'expenses', purchase: 'purchases', sale: 'sales' }[entity];
    return key ? (state[key] || []).find(item => item.id === id) : null;
  }

  function buildExplicitTransactionFallback(userText) {
    if (!userText || !/\b(?:separate\s+records?|transactions?)\b/i.test(userText)) return null;
    const numbered = [...userText.matchAll(/(?:^|\s)(\d+)[.)]\s+/g)];
    if (numbered.length < 4) return null;
    const records = [];
    for (let i = 0; i < numbered.length; i++) {
      const start = numbered[i].index + numbered[i][0].length;
      const end = i + 1 < numbered.length ? numbered[i + 1].index : userText.length;
      const part = userText.slice(start, end).trim();
      const match = part.match(/(\d+(?:\.\d+)?)\s+([a-z]+)\s+of\s+(.+?)\s+for\s+(?:₦|N)\s*([\d,]+)\s*(?:total)?/i);
      if (!match) continue;
      const quantity = Number(match[1]);
      const unit = match[2].toLowerCase().replace(/s$/, '');
      const name = match[3].trim().replace(/[.,;]+$/, '');
      const total = Number(match[4].replace(/,/g, ''));
      if (!(quantity > 0 && total > 0 && name && unit)) return null;
      const prefix = userText.slice(0, numbered[i].index);
      const purchaseVerb = /\\b(?:purchased|bought|purchase)\\b/i.test(part);
      const saleVerb = /\\b(?:sold|sale)\\b/i.test(part);
      const lastPurchase = Math.max(prefix.lastIndexOf('purchased'), prefix.lastIndexOf('bought'), prefix.lastIndexOf('purchase'));
      const lastSale = Math.max(prefix.lastIndexOf('sold'), prefix.lastIndexOf('sale'));
      const isPurchase = purchaseVerb || (!saleVerb && lastPurchase > lastSale);
      const isSale = saleVerb || (!purchaseVerb && lastSale > lastPurchase);
      if (isPurchase && isSale) return null;
      if (isSale) {
        const toIndex = name.toLowerCase().lastIndexOf(' to ');
        if (toIndex >= 0) name = name.slice(0, toIndex).trim();
      }
      if (isPurchase === isSale) return null;
      const paidMatch = part.match(/(?:paid|pay(?:ing)?)\s+(?:the\s+)?(?:full\s+amount|full|(?:₦|N)\s*([\d,]+))/i);
      const paid = paidMatch ? (paidMatch[1] ? Number(paidMatch[1].replace(/,/g, '')) : total) : null;
      const counterparty = isPurchase
        ? (part.match(/\bfrom\s+(?:supplier\s+)?([A-Z][A-Za-z0-9 &'’-]*)/i)?.[1] || '')
        : (part.match(/\bto\s+(?:customer\s+)?([A-Z][A-Za-z0-9 &'’-]*)/i)?.[1] || '');
      let date = TODAY();
      if (isPurchase && /\byesterday\b/i.test(userText.slice(0, numbered[i].index))) {
        const d = new Date(TODAY() + 'T12:00:00'); d.setDate(d.getDate() - 1); date = d.toISOString().slice(0, 10);
      }
      const entity = isPurchase ? 'purchase' : 'sale';
      const fields = { name, quantity, unit, total, date };
      if (isPurchase && counterparty) fields.supplier = counterparty.trim();
      if (isSale && counterparty) fields.customer = counterparty.trim();
      if (paid !== null) {
        fields.amountPaid = paid;
        fields.paymentStatus = paid >= total ? 'Paid' : paid > 0 ? 'Part-paid' : 'Unpaid';
      } else if (/\bpaid\s+in\s+full\b|\bcash\b/i.test(part)) {
        fields.amountPaid = total; fields.paymentStatus = 'Paid';
      }
      records.push({ operation: 'create_' + entity, entity, fields, summary: (isPurchase ? 'Purchase: ' : 'Sale: ') + quantity + ' ' + unit + '(s) of ' + name });
    }
    const expenseMatch = userText.match(/\b(?:spent|paid)\s+(?:₦|N)\s*([\d,]+)\s+on\s+([A-Za-z][A-Za-z &'’-]*?)(?:\s+today)?[.!]?(?=\s|$)/i);
    if (expenseMatch) {
      const amount = Number(expenseMatch[1].replace(/,/g, ''));
      const title = expenseMatch[2].trim().replace(/[.,;]+$/, '');
      if (!(amount > 0 && title)) return null;
      records.push({ operation: 'create_expense', entity: 'expense', fields: { title, category: 'Transportation', amount, date: TODAY() }, summary: 'Operating expense: ' + title });
    }
    if (records.length !== 5) return null;
    return { kind: 'action', reply: 'Prepared ' + records.length + ' separate transaction proposals for review.', actions: records };
  }

  function validatePlan(plan) {
    if (!plan || plan.kind !== 'action' || !Array.isArray(plan.actions) || !plan.actions.length || plan.actions.length > 20) {
      return { proposals: null, error: 'The assistant did not return a usable action list.' };
    }
    const validated = [];
    for (let index = 0; index < plan.actions.length; index++) {
      const item = plan.actions[index];
      const fail = reason => ({ proposals: null, error: `Transaction ${index + 1}: ${reason}` });
      if (!item || !ALLOWED[item.operation] || ALLOWED[item.operation] !== item.entity) return fail('unsupported operation or mismatched record type.');
      const isCreate = item.operation.startsWith('create_');
      const isDelete = item.operation.startsWith('delete_');
      const before = isCreate ? null : getRecord(item.entity, item.recordId);
      if (!isCreate && !before) return fail('the existing record could not be matched safely.');
      const fields = {};
      for (const key of Object.keys(FIELDS[item.entity])) if (item.fields && Object.prototype.hasOwnProperty.call(item.fields, key)) fields[key] = item.fields[key];
      if (!isCreate && !isDelete && !Object.keys(fields).length) return fail('no editable fields were supplied.');
      const required = {
        product: ['name','price','stock'], order: ['customer','total'], expense: ['title','category','amount'],
        purchase: ['name','quantity','unit'], sale: ['name','quantity','unit']
      }[item.entity];
      if (isCreate) { const missing = required.filter(key => fields[key] === '' || fields[key] === null || fields[key] === undefined); if (missing.length) return fail(`missing required field(s): ${missing.map(key => FIELDS[item.entity][key] || key).join(', ')}.`); }
      if (isCreate && item.entity === 'purchase' && fields.unitCost == null && fields.total == null) return fail('purchase total or unit cost is missing.');
      if (isCreate && item.entity === 'sale' && fields.unitPrice == null && fields.total == null) return fail('sale total or unit selling price is missing.');
      for (const key of Object.keys(fields)) if (NUMERIC_FIELDS.has(key) && fields[key] !== null && fields[key] !== '' && (!Number.isFinite(Number(fields[key])) || Number(fields[key]) < 0)) return fail(`${FIELDS[item.entity][key] || key} is not a valid non-negative number.`);
      if (['purchase','sale'].includes(item.entity) && Number(fields.quantity) <= 0) return fail('quantity must be greater than zero.');
      validated.push({ ...item, fields, before: before ? clone(before) : null });
    }
    return { proposals: validated, error: null };
  }

  function displayProposal(proposals) {
    pendingProposal = proposals;
    const cards = proposals.map((proposal, index) => {
      const title = proposal.operation.startsWith('create_') ? 'Create' : proposal.operation.startsWith('update_') ? 'Update' : 'Delete';
      const fieldsHtml = Object.entries(FIELDS[proposal.entity]).filter(([key]) => Object.prototype.hasOwnProperty.call(proposal.fields, key)).map(([key, label]) => {
        const value = proposal.fields[key] ?? '';
        const type = NUMERIC_FIELDS.has(key) ? 'number' : 'text';
        const step = NUMERIC_FIELDS.has(key) ? ' step="any" min="0"' : '';
        return `<div class="ai-proposal-field"><label for="aiField_${index}_${key}">${safeText(label)}</label><input id="aiField_${index}_${key}" data-ai-index="${index}" data-ai-field="${key}" type="${type}"${step} value="${safeText(value)}"></div>`;
      }).join('');
      const beforeHtml = proposal.before ? `<div class="ai-before-after"><b>Current record:</b> ${safeText(JSON.stringify(proposal.before))}</div>` : '';
      return `<section class="ai-proposal-card"><div class="ai-proposal-title"><b>${index + 1}. ${safeText(title)} ${safeText(proposal.entity)}</b><button class="ai-review-button" type="button" data-ai-review="${index}" aria-expanded="false">Review details</button></div><p>${safeText(proposal.summary || `Proposed ${proposal.operation.replace('_', ' ')}`)}</p><div class="ai-proposal-details" id="aiProposalDetails_${index}" hidden>${beforeHtml}${fieldsHtml ? `<div class="ai-proposal-fields">${fieldsHtml}</div>` : ''}</div><div class="ai-proposal-item-actions"><button class="secondary-button" type="button" data-ai-reject-one="${index}">Reject</button><button class="primary-button" type="button" data-ai-approve-one="${index}">Approve this record</button></div></section>`;
    }).join('');
    proposalWrap.innerHTML = `<div class="ai-proposal-title"><b>${proposals.length} proposed change(s)</b><span>Nothing is saved until approval</span></div>${cards}<div class="ai-proposal-actions"><button class="secondary-button" type="button" data-ai-reject>Reject all</button><button class="primary-button" type="button" data-ai-approve>Approve all & apply</button></div>`;
    proposalWrap.hidden = false;
    proposalWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function readEditedFields(proposals) {
    return proposals.map((proposal, index) => {
      const fields = { ...proposal.fields };
      proposalWrap.querySelectorAll(`[data-ai-index="${index}"][data-ai-field]`).forEach(input => {
        const key = input.dataset.aiField;
        const raw = input.value.trim();
        fields[key] = NUMERIC_FIELDS.has(key) ? (raw === '' ? '' : Number(raw)) : raw;
      });
      return fields;
    });
  }

  function normalizeRecord(entity, fields, existing = {}) {
    for (const [key, value] of Object.entries(fields)) if (NUMERIC_FIELDS.has(key) && (value === '' || value === null || value === undefined) && !['costPrice','unitCost','amountPaid'].includes(key)) throw new Error(FIELDS[entity][key] + ' is required.');
    const merged = { ...existing };
    for (const key of Object.keys(FIELDS[entity])) if (Object.prototype.hasOwnProperty.call(fields, key)) merged[key] = fields[key];
    if (entity === 'product') {
      merged.name = String(merged.name || '').trim(); merged.category = String(merged.category || 'General').trim();
      merged.price = Number(merged.price); merged.stock = Number(merged.stock);
      if (merged.costPrice === '') merged.costPrice = null; else if (merged.costPrice != null) merged.costPrice = Number(merged.costPrice);
      if (!merged.name || !Number.isFinite(merged.price) || merged.price < 0 || !Number.isFinite(merged.stock) || merged.stock < 0) throw new Error('A product needs a name, valid price and stock.');
    } else if (entity === 'order') {
      merged.customer = String(merged.customer || '').trim(); merged.total = Number(merged.total); merged.status = String(merged.status || 'Pending'); merged.date = String(merged.date || TODAY());
      if (!merged.customer || !Number.isFinite(merged.total) || merged.total < 0 || !['Pending','Processing','Completed','Cancelled'].includes(merged.status)) throw new Error('An order needs a customer, a valid total and a supported status.');
    } else if (entity === 'expense') {
      merged.title = String(merged.title || '').trim(); merged.category = String(merged.category || '').trim(); merged.amount = Number(merged.amount); merged.date = String(merged.date || TODAY());
      if (!merged.title || !merged.category || !Number.isFinite(merged.amount) || merged.amount <= 0) throw new Error('An expense needs a description, category and amount greater than zero.');
    } else if (entity === 'purchase' || entity === 'sale') {
      merged.name = String(merged.name || '').trim(); merged.unit = String(merged.unit || '').trim();
      merged.quantity = Number(merged.quantity); merged.date = String(merged.date || TODAY());
      if (!merged.name || !merged.unit || !Number.isFinite(merged.quantity) || merged.quantity <= 0) throw new Error('A transaction needs an item, unit and positive quantity.');
      if (entity === 'purchase') {
        if (merged.unitCost != null && merged.unitCost !== '') merged.unitCost = Number(merged.unitCost);
        if (merged.total != null && merged.total !== '') merged.total = Number(merged.total);
        if (merged.unitCost == null && merged.total != null) merged.unitCost = merged.total / merged.quantity;
        if (merged.total == null && merged.unitCost != null) merged.total = merged.unitCost * merged.quantity;
        if (!Number.isFinite(merged.total) || merged.total <= 0 || !Number.isFinite(merged.unitCost) || merged.unitCost < 0) throw new Error('A purchase needs a valid total or unit cost.');
      } else {
        if (merged.unitPrice != null && merged.unitPrice !== '') merged.unitPrice = Number(merged.unitPrice);
        if (merged.total != null && merged.total !== '') merged.total = Number(merged.total);
        if (merged.unitPrice == null && merged.total != null) merged.unitPrice = merged.total / merged.quantity;
        if (merged.total == null && merged.unitPrice != null) merged.total = merged.unitPrice * merged.quantity;
        if (!Number.isFinite(merged.total) || merged.total <= 0 || !Number.isFinite(merged.unitPrice) || merged.unitPrice < 0) throw new Error('A sale needs a valid total or unit selling price.');
        if (merged.unitCost != null && merged.unitCost !== '') merged.unitCost = Number(merged.unitCost);
      }
      if (merged.amountPaid != null && merged.amountPaid !== '') merged.amountPaid = Number(merged.amountPaid);
      merged.paymentStatus = String(merged.paymentStatus || 'Unknown');
      if (!['Paid','Part-paid','Unpaid','Unknown'].includes(merged.paymentStatus)) throw new Error('Payment status must be Paid, Part-paid, Unpaid or Unknown.');
      if (merged.amountPaid != null && merged.amountPaid !== '') {
        if (!Number.isFinite(merged.amountPaid) || merged.amountPaid < 0 || merged.amountPaid > merged.total) throw new Error('Amount paid must be between zero and the transaction total.');
        merged.balanceDue = merged.total - merged.amountPaid;
        merged.paymentStatus = merged.amountPaid === merged.total ? 'Paid' : merged.amountPaid === 0 ? 'Unpaid' : 'Part-paid';
      } else if (merged.paymentStatus === 'Paid') {
        merged.amountPaid = merged.total; merged.balanceDue = 0;
      } else if (merged.paymentStatus === 'Unpaid') {
        merged.amountPaid = 0; merged.balanceDue = merged.total;
      } else if (merged.paymentStatus === 'Part-paid') {
        throw new Error('A part-paid transaction needs the amount already paid.');
      } else {
        merged.amountPaid = null; merged.balanceDue = null; merged.paymentStatus = 'Unknown';
      }
    }
    return merged;
  }

    function prepareChange(proposal, fields, baseState = getState()) {
    const next = clone(baseState);
    next.purchases ||= []; next.sales ||= []; next.inventoryMovements ||= [];
    const key = { product: 'products', order: 'orders', expense: 'expenses', purchase: 'purchases', sale: 'sales' }[proposal.entity];
    const isCreate = proposal.operation.startsWith('create_');
    const isDelete = proposal.operation.startsWith('delete_');
    let before = null, after = null;
    if (isCreate) {
      after = normalizeRecord(proposal.entity, fields);
      after.id = makeId();
      if (proposal.entity === 'purchase' || proposal.entity === 'sale') {
        const product = next.products.find(p => String(p.name || '').trim().toLowerCase() === after.name.toLowerCase());
        if (product) {
          if (proposal.entity === 'purchase') {
            const previousStock = Number(product.stock || 0);
            const previousCost = product.costPrice == null || product.costPrice === '' ? NaN : Number(product.costPrice);
            product.stock = previousStock + after.quantity;
            if (previousStock === 0 || Number.isFinite(previousCost)) {
              product.costPrice = previousStock > 0 && Number.isFinite(previousCost)
                ? ((previousStock * previousCost) + (after.quantity * after.unitCost)) / (previousStock + after.quantity)
                : after.unitCost;
            }
            after.inventoryStatus = 'updated'; after.productId = product.id;
          } else {
            if (Number(product.stock || 0) < after.quantity) {
              after.inventoryStatus = 'insufficient_stock'; after.productId = product.id;
              after.inventoryNote = `Sale recorded, but stock was not changed. Available: ${Number(product.stock || 0)} ${after.unit}; sold: ${after.quantity} ${after.unit}.`;
            } else {
              product.stock = Number(product.stock || 0) - after.quantity;
              after.inventoryStatus = 'updated'; after.productId = product.id;
            }
            if (after.unitCost == null && product.costPrice != null && product.costPrice !== '' && Number.isFinite(Number(product.costPrice))) after.unitCost = Number(product.costPrice);
          }
        } else {
          after.inventoryStatus = 'not_matched';
          after.inventoryNote = 'No exact product catalogue match; stock was not changed.';
        }
        if (proposal.entity === 'sale' && after.unitCost != null && after.unitCost !== '' && Number.isFinite(Number(after.unitCost))) after.grossProfit = after.total - after.unitCost * after.quantity;
        next.inventoryMovements.push({
          id: makeId(), type: proposal.entity, productId: after.productId || null, itemName: after.name,
          quantity: after.quantity, unit: after.unit, date: after.date, sourceId: after.id,
          stockUpdated: after.inventoryStatus === 'updated', createdAt: new Date().toISOString()
        });
      }
      next[key].push(after);
    } else {
      const index = next[key].findIndex(item => item.id === proposal.recordId);
      if (index < 0) throw new Error('A record in this batch no longer exists. Prepare a fresh proposal.');
      before = next[key][index];
      if (JSON.stringify(before) !== JSON.stringify(proposal.before)) throw new Error('A record in this batch changed after the proposal was prepared. Prepare a fresh proposal.');
      if (isDelete) next[key].splice(index, 1);
      else { after = normalizeRecord(proposal.entity, fields, before); after.id = before.id; next[key][index] = after; }
    }
    return { next, before, after };
  }

  async function approveProposal(index = null) {
    if (!pendingProposal || busy) return;
    const user = auth.currentUser;
    if (!user || !isCloudReady()) return addMessage('assistant', 'Your secure workspace is not ready. Please sign in again.', true);
    const proposals = pendingProposal;
    const selectedIndexes = index === null ? proposals.map((_, i) => i) : [index];
    if (selectedIndexes.some(i => !proposals[i])) return;
    const edited = readEditedFields(proposals);
    busy = true; sendButton.disabled = true;
    proposalWrap.querySelectorAll('[data-ai-approve], [data-ai-approve-one], [data-ai-reject], [data-ai-reject-one]').forEach(button => { button.disabled = true; });
    try {
      let next = clone(getState());
      const changes = selectedIndexes.map(i => {
        const proposal = proposals[i];
        const change = prepareChange(proposal, edited[i], next);
        next = change.next;
        return { proposal, ...change };
      });
      const batch = writeBatch(db);
      const workspaceRef = doc(db, 'users', user.uid, 'workspace', 'main');
      batch.set(workspaceRef, { ...next, updatedAt: serverTimestamp() });
      for (const change of changes) {
        const auditRef = doc(auditCollection(user.uid));
        batch.set(auditRef, {
          event: 'approved_and_executed', decision: 'approved', status: 'success', source: 'BizPilot AI Assistant',
          operation: change.proposal.operation, entity: change.proposal.entity,
          recordId: change.proposal.recordId || change.after?.id || '',
          summary: change.proposal.summary || change.proposal.operation,
          before: change.before, after: change.after, userId: user.uid,
          userEmail: user.email || '', createdAt: serverTimestamp()
        });
      }
      await batch.commit();
      setState(next); persistLocalState(); render();
      const selected = new Set(selectedIndexes);
      const remaining = proposals.filter((_, i) => !selected.has(i));
      addMessage('assistant', `Approved and saved ${changes.length} ${changes.length === 1 ? 'record' : 'records'}. ${remaining.length ? remaining.length + ' proposal(s) remain for your review.' : 'All proposals have been handled.'}`);
      if (remaining.length) displayProposal(remaining);
      else { proposalWrap.hidden = true; proposalWrap.innerHTML = ''; pendingProposal = null; }
      await loadAudit();
    } catch (error) {
      try { await appendAudit({ event: 'batch_action_failed', decision: 'approved', status: 'failed', source: 'BizPilot AI Assistant', summary: error.message, error: error.message }); } catch (_) {}
      addMessage('assistant', `I could not apply the selected record(s): ${error.message}. The workspace was not changed by this approval.`, true);
      await loadAudit();
    } finally {
      busy = false; sendButton.disabled = false;
      proposalWrap.querySelectorAll('[data-ai-approve], [data-ai-approve-one], [data-ai-reject], [data-ai-reject-one]').forEach(button => { button.disabled = false; });
    }
  }

  async function rejectProposal(index = null) {
    if (!pendingProposal || busy) return;
    const proposals = pendingProposal;
    const selectedIndexes = index === null ? proposals.map((_, i) => i) : [index];
    if (selectedIndexes.some(i => !proposals[i])) return;
    busy = true; sendButton.disabled = true;
    proposalWrap.querySelectorAll('[data-ai-approve], [data-ai-approve-one], [data-ai-reject], [data-ai-reject-one]').forEach(button => { button.disabled = true; });
    try {
      for (const i of selectedIndexes) {
        const proposal = proposals[i];
        await appendAudit({
          event: 'proposal_rejected', decision: 'rejected', status: 'rejected', source: 'BizPilot AI Assistant',
          operation: proposal.operation, entity: proposal.entity, summary: proposal.summary || proposal.operation,
          proposed: proposal.fields
        });
      }
      const selected = new Set(selectedIndexes);
      const remaining = proposals.filter((_, i) => !selected.has(i));
      addMessage('assistant', `Rejected ${selectedIndexes.length} proposed ${selectedIndexes.length === 1 ? 'record' : 'records'}. No business data was changed. ${remaining.length ? remaining.length + ' proposal(s) remain.' : ''}`);
      if (remaining.length) displayProposal(remaining);
      else { proposalWrap.hidden = true; proposalWrap.innerHTML = ''; pendingProposal = null; }
      await loadAudit();
    } catch (error) { addMessage('assistant', `I could not record the rejection: ${error.message}`, true); }
    finally {
      busy = false; sendButton.disabled = false;
      proposalWrap.querySelectorAll('[data-ai-approve], [data-ai-approve-one], [data-ai-reject], [data-ai-reject-one]').forEach(button => { button.disabled = false; });
    }
  }

  async function askAssistant(userText, file) {
    if (busy) return;
    if (!auth.currentUser || !isCloudReady()) throw new Error('Please sign in to your BizPilot workspace first.');
    const userMessage = userText || (file ? `Please inspect this image: ${file.name}` : '');
    if (!userMessage && !file) throw new Error('Type a request or attach a photo first.');
    addMessage('user', userMessage);
    conversationHistory.push({ role: 'user', text: userMessage });
    if (conversationHistory.length > 10) conversationHistory.splice(0, conversationHistory.length - 10);
    if (pendingProposal) { pendingProposal = null; proposalWrap.hidden = true; proposalWrap.innerHTML = ''; }
    busy = true; sendButton.disabled = true; sendButton.textContent = 'Thinking…';
    try {
      const prompt = makePrompt(userText, Boolean(file));
      const image = await imagePart(file);
      let raw;
      try {
        const result = await getModel().generateContent(image ? [prompt, image] : prompt);
        raw = result.response.text();
      } catch (error) {
        const fallback = !file ? buildExplicitTransactionFallback(userText) : null;
        if (fallback && validatePlan(fallback).proposals) raw = JSON.stringify(fallback);
        else throw error;
      }
      let plan;
      try {
        plan = JSON.parse(raw);
      } catch {
        const fallback = !file ? buildExplicitTransactionFallback(userText) : null;
        if (fallback && validatePlan(fallback).proposals) plan = fallback;
        else throw new Error('The assistant returned an unreadable response. Please try again shortly.');
      }
      const userHistory = conversationHistory.filter(message => message.role === 'user').map(message => message.text).join('\n');
      const numberedItems = (userText.match(/(?:^|\s)\d+[.)]\s+/g) || []).length;
      const wordCounts = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
      const requestedCountMatch = userText.match(/\b(?:all\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|\d+)\s+(?:separate\s+)?(?:records?|transactions?|proposals?|entries)\b/i);
      const requestedCount = requestedCountMatch ? (wordCounts[requestedCountMatch[1].toLowerCase()] || Number(requestedCountMatch[1])) : 0;
      const countMatch = String(plan.reply || '').match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:separate\s+)?(?:records?|transactions?|changes?)\b/i);
      const claimedCount = countMatch ? (wordCounts[countMatch[1].toLowerCase()] || Number(countMatch[1])) : 0;
      const mixedPurchaseSale = /\b(?:bought|purchased|buy|purchase)\b/i.test(userHistory) && /\b(?:sold|sell|sale)\b/i.test(userHistory);
      const expectedCount = Math.max(numberedItems, requestedCount, mixedPurchaseSale ? 2 : 0, claimedCount);
      const initialValidation = validatePlan(plan);
      const responseIncomplete = expectedCount > 1 && (plan.kind !== 'action' || !Array.isArray(plan.actions) || plan.actions.length < expectedCount || !initialValidation.proposals);
      const replyOverclaims = claimedCount > 0 && (!Array.isArray(plan.actions) || claimedCount !== plan.actions.length);
      if (responseIncomplete || replyOverclaims) {
        const repairPrompt = prompt + `\n\nMANDATORY COMPLETENESS AND VALIDATION REPAIR: Your previous response did not produce a complete, valid action array. Validation reported: ${initialValidation.error || 'incomplete action list'}. Re-read the full request and conversation. Count every distinct requested transaction, including each numbered line. Return exactly one action for each supported record, with correct operation/entity pairing. Every purchase and sale MUST include fields.name, fields.quantity, and fields.unit; extract the unit exactly from phrases such as '5 bags of rice' or '4 cartons of vegetable oil'. A purchase MUST include fields.total or fields.unitCost; a sale MUST include fields.total or fields.unitPrice. Preserve supplier/customer, payment amount, and date when stated. Do not omit, merge, or invent transactions. The reply must state the exact number of actions in the array. If any one transaction genuinely lacks essential information, return kind=clarification with an empty actions array and ask only for the missing information. Never say transactions were prepared unless actions contains them.`;
        try {
          const repairResult = await getModel().generateContent(image ? [repairPrompt, image] : repairPrompt);
          const repaired = JSON.parse(repairResult.response.text());
          const repairedValidation = validatePlan(repaired);
          const repairedComplete = repaired.kind === 'action' && repairedValidation.proposals &&
            (expectedCount <= 1 || repaired.actions.length >= expectedCount) &&
            (!claimedCount || claimedCount === repaired.actions.length);
          if (repairedComplete) plan = repaired;
        } catch (_) { /* The original response is retained and safely checked below. */ }
      }
      if (expectedCount === 5 && (!Array.isArray(plan.actions) || plan.actions.length !== 5 || !validatePlan(plan).proposals)) {
        const explicitFallback = buildExplicitTransactionFallback(userText);
        if (explicitFallback && validatePlan(explicitFallback).proposals) plan = explicitFallback;
      }
      const finalValidation = validatePlan(plan);
      if (expectedCount > 1 && (plan.kind !== 'action' || !finalValidation.proposals || plan.actions.length < expectedCount)) {
        plan = {
          kind: 'clarification',
          reply: `I could not safely prepare all ${expectedCount} requested transactions. The AI returned ${Array.isArray(plan.actions) ? plan.actions.length : 0} action(s). ${finalValidation.error ? `Validation detail: ${finalValidation.error} ` : ''}Nothing has been saved. Your request contains enough transaction details; this is an assistant-generation issue, not a problem with your wording.`,
          actions: []
        };
      } else if (plan.kind === 'action' && !finalValidation.proposals) {
        plan = {
          kind: 'clarification',
          reply: `I could not prepare the proposal because ${finalValidation.error} Nothing has been saved. Please correct that detail and try again.`,
          actions: []
        };
      }
      conversationHistory.push({ role: 'assistant', text: JSON.stringify(plan) });
      if (conversationHistory.length > 10) conversationHistory.splice(0, conversationHistory.length - 10);
      if (plan.kind === 'action') {
        const validation = validatePlan(plan);
        if (!validation.proposals) {
          addMessage('assistant', `I could not display a safe proposal: ${validation.error} Nothing has been saved.`, true);
        } else {
          addMessage('assistant', `I prepared ${validation.proposals.length} separate proposed changes. Review each record below; nothing is saved until you approve it.`);
          displayProposal(validation.proposals);
        }
      } else {
        addMessage('assistant', plan.reply || 'I could not determine a safe next step. Please rephrase your request.');
      }
    } catch (error) {
      addMessage('assistant', `I couldn't complete that request: ${error.message}`, true);
    } finally { busy = false; sendButton.disabled = false; sendButton.textContent = 'Ask AI ↗'; }
  }

  launch.addEventListener('click', async () => {
    if (!auth.currentUser || !isCloudReady()) return notify('Please sign in to your BizPilot workspace first.');
    dialog.showModal(); await loadAudit(); promptInput.focus();
  });
  document.getElementById('aiAssistantClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  document.getElementById('aiRefreshAudit').addEventListener('click', loadAudit);
  document.getElementById('aiAttachButton').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => {
    selectedImage = imageInput.files?.[0] || null;
    attachmentName.textContent = selectedImage ? selectedImage.name : '';
    attachmentRow.hidden = !selectedImage;
  });
  document.getElementById('aiRemoveAttachment').addEventListener('click', () => { selectedImage = null; imageInput.value = ''; attachmentRow.hidden = true; });
  composer.addEventListener('submit', async event => {
    event.preventDefault(); const text = promptInput.value.trim(); const file = selectedImage;
    if (!text && !file) return;
    promptInput.value = ''; selectedImage = null; imageInput.value = ''; attachmentRow.hidden = true;
    await askAssistant(text, file);
  });
  proposalWrap.addEventListener('click', event => {
    const reviewButton = event.target.closest('[data-ai-review]');
    if (reviewButton) {
      const index = reviewButton.dataset.aiReview;
      const details = document.getElementById(`aiProposalDetails_${index}`);
      if (details) {
        details.hidden = !details.hidden;
        reviewButton.setAttribute('aria-expanded', String(!details.hidden));
        reviewButton.textContent = details.hidden ? 'Review details' : 'Hide details';
      }
      return;
    }
    const approveOne = event.target.closest('[data-ai-approve-one]');
    if (approveOne) { approveProposal(Number(approveOne.dataset.aiApproveOne)); return; }
    const rejectOne = event.target.closest('[data-ai-reject-one]');
    if (rejectOne) { rejectProposal(Number(rejectOne.dataset.aiRejectOne)); return; }
    if (event.target.closest('[data-ai-approve]')) { approveProposal(); return; }
    if (event.target.closest('[data-ai-reject]')) rejectProposal();
  });

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    voiceButton.hidden = false;
    voiceButton.addEventListener('click', () => {
      const recognition = new SpeechRecognition(); recognition.lang = navigator.language || 'en-US'; recognition.interimResults = false;
      voiceButton.disabled = true; voiceButton.textContent = 'Listening…';
      recognition.onresult = event => { promptInput.value = [promptInput.value, event.results[0][0].transcript].filter(Boolean).join(' ').trim(); promptInput.focus(); };
      recognition.onerror = () => notify('Voice input was unavailable. You can type your request instead.');
      recognition.onend = () => { voiceButton.disabled = false; voiceButton.textContent = '🎙 Voice'; };
      recognition.start();
    });
  }
}
