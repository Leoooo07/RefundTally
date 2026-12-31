'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, 'RefundTally.html'),'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script\b[^>]*>/gi)].map(x=>x[1]);
const lib = vm.runInNewContext(scripts[0]+'\nengine');
const {analyse, sample, importCSV, encodeCSV, fields, when, iso} = lib;
const example = () => structuredClone(sample);

test('standalone scripts compile, controls exist and remote requests are disabled',()=>{
  assert.equal(scripts.length,2);
  new vm.Script(scripts.join('\n'));
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for (const m of scripts[1].matchAll(/\$\('([\w]+)'\)/g)) assert.ok(ids.includes(m[1])||m[1]==='catchup',m[1]);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/\bfetch\(|innerHTML|localStorage|<script src=/i);
});
test('example CSV round trip including UTF-8 marker',()=>{
  const csv=encodeCSV([fields,...sample.entries.map(r=>fields.map(k=>r[k]))]);
  assert.equal(JSON.stringify(importCSV(csv)),JSON.stringify(sample.entries));
});
test('real calendar days and alternate date format',()=>{
  assert.equal(iso(when('29/02/2024')),'2024-02-29');
  for(const d of ['29/02/2025','2026-02-30','2026-13-01','11-03-2024','']) assert.throws(()=>when(d));
});
test('malformed CSV is rejected and user text is escaped for spreadsheet export',()=>{
  for (const t of ['wrong,headers\na,b',fields.join(',')+'\n"bad',fields.join(',')+'\nabc',fields.join(',')+',date\nabc']) assert.throws(()=>importCSV(t));
  assert.match(encodeCSV([[' =2+3','@sum']]),/"' =2\+3","'@sum"/);
});
test('reject invalid, negative and fractional paise amounts',()=>{
  for(const a of ['1.001','-1','0','1e3','1,00','1000000000.01']) {
    const p=example();p.entries[0].amount=a;assert.throws(()=>analyse(p));
  }
});
test('reject oversized or unsafe input',()=>{
  const p=example();p.entries=Array(2001).fill(p.entries[0]);
  assert.throws(()=>analyse(p),/2,000/);
  assert.throws(()=>importCSV('A'.repeat(5000001)),/5 MB/);
});
test('sample separates received, open, late and suggested credits',()=>{
  const d=analyse(example());
  assert.equal(d.open,369000); assert.equal(d.late,220000); assert.equal(d.pending,348000);
  assert.equal(d.paid,424950); assert.equal(d.expected,793950);
  assert.equal(d.claims.find(c=>c.id==='R-102').state,'Covered');
});
test('confirming the unique candidate affects only its own row',()=>{
  const p=example(),d=analyse(p);
  const unique=d.unlinked.filter(r=>r.unique);
  assert.equal(unique.length,1);
  const [r]=unique;assert.equal(p.entries[r.index].id,'C-6');
  p.entries[r.index].claim_id=r.suggestions[0];
  const after=analyse(p);
  assert.equal(after.open,149000);
  assert.equal(after.pending,128000);
  assert.equal(after.late,0);
  assert.equal(after.credits.length,d.credits.length);
});
test('many credits for a claim and many claims for one credit remain unlinked',()=>{
  const p=example();
  p.entries.push({...p.entries[2],id:'R-EXTRA'});
  const d=analyse(p);
  assert.equal(d.unlinked[0].suggestions.length,2);
  assert.equal(d.unlinked[0].unique,false);
  assert.equal(d.open,433000);
});
test('a linked partial reversal reopens the refund, including a single paisa',()=>{
  const p=example();p.entries.push({...p.entries[6],type:'reversal',id:'V1',amount:'0.01'});
  const r=analyse(p);
  assert.equal(r.late,220001);
  p.entries.at(-1).amount='1300';
  assert.throws(()=>analyse(p),/reverses/);
});
test('overpayment on one claim never erases another balance',()=>{
  const p=example();p.entries[5].amount='550';
  const d=analyse(p);
  assert.equal(d.extra,5000);assert.equal(d.open,369000);
  assert.equal(d.expected,d.paid-d.extra+d.open);
});
test('a due-today claim is not late',()=>{
  const p=example();p.entries[0].due=p.asOf;
  assert.equal(analyse(p).late,0);assert.equal(analyse(p).claims[0].state,'Partial');
});
test('invalid links, duplicate IDs, future dates and wrong merchants are rejected',()=>{
  for (const change of [{id:'c-2'},{claim_id:'bad'},{date:'2026-08-01'},{date:'2026-06-01'},{merchant:'Wrong'}]) {
    const p=example();Object.assign(p.entries[4],change);assert.throws(()=>analyse(p));
  }
});
test('merchant normalisation, case insensitive IDs and paise',()=>{
  const p=example();p.entries[4].merchant=' ORBIT   air ';p.entries[4].claim_id='r-101';
  p.entries[4].amount='3,000.01';
  assert.equal(analyse(p).open,368999);
});
test('report escapes formula text and exposes open and unlinked rows separately',()=>{
  const p=example();p.entries[3].merchant='=TEST()';
  const csv=lib.report(p);assert.match(csv,/"'=TEST/);
  assert.equal(csv.trim().split('\n').length,8);
  assert.equal(csv.match(/"Unlinked"/g).length,3);
});
test('StatementCheck appends positive credits only and never guesses a link',()=>{
  const p=example(),csv="﻿\"record\",\"date\",\"description\",\"reference\",\"debit\",\"credit\",\"balance\",\"expected\",\"gap\",\"flags\"\n2,\"2026-06-01\",\"Opening deposit\",\"TX201\",0,5000,15000,15000,0,\"OK\"\n3,\"2026-06-02\",\"Studio rent\",\"TX202\",3500,0,11500,11500,0,\"OK\"\n4,\"2026-06-04\",\"Card settlement\",\"TX203\",0,1290.5,12765.5,12790.5,-25,\"Balance gap\"\n5,\"2026-06-05\",\"Postage\",\"TX204\",410,0,12355.5,12355.5,0,\"Repeated reference\"\n6,\"2026-06-05\",\"Postage\",\"TX204\",410,0,11945.5,11945.5,0,\"Repeated reference\"\n7,\"2026-06-06\",\"Refund\",\"TX206\",0,410,12355.5,12355.5,0,\"OK\"\n8,\"2026-06-08\",\"Service fee\",\"TX207\",99.5,0,12256,12256,0,\"OK\"\n";
  const items=lib.fromStatement(csv,p);
  assert.equal(items.length,3);assert.ok(items.every(x=>!x.claim_id));
  p.entries.push(...items);
  const d=analyse(p);assert.equal(d.open,369000);assert.equal(d.pending,1018050);
  p.entries.push(...items);assert.throws(()=>analyse(p),/unique/);
});

test('overlap checks linked and unlinked credits, including repeats inside one file',()=>{
  const base={type:'credit',merchant:'Maple Store',date:'2026-06-06',amount:'410.00',claim_id:''};
  const incoming={...base,date:'06/06/2026',amount:'410',merchant:' maple  STORE '};
  const plan={entries:[{...base,claim_id:'R-1'}, {...base,type:'claim',amount:'5'},
    {...base,type:'reversal',amount:'6'}, {...base,amount:'7'}]};
  const batch=[incoming,{...base,amount:'410.01'},{...base,date:'2026-06-07'},
    {...base,merchant:'Other'},...['5','6','7','9','9'].map(amount=>({...base,amount}))];
  const before=JSON.stringify([plan,batch]);
  assert.deepEqual(Array.from(lib.possibleRepeats(plan,batch).filter(r=>!r.renamed),r=>r.paise),[41000,700,900]);
  assert.equal(JSON.stringify([plan,batch]),before);
});

test('a renamed credit is weaker evidence, only against credits already in the plan',()=>{
  const base={type:'credit',merchant:'Refund',date:'2026-06-06',amount:'410.00',claim_id:''};
  const plan={entries:[base,{...base,merchant:'REFUND  '},{...base,merchant:'Maple Refund'},
    {...base,type:'claim',amount:'5'},{...base,type:'reversal',amount:'6'}]};
  const found=batch=>JSON.parse(JSON.stringify(lib.possibleRepeats(plan,batch)));
  const renamed={...base,date:'06/06/2026',amount:'410',merchant:'UPI REV MAPLE STORE'};
  assert.deepEqual(found([renamed]),[{date:'2026-06-06',paise:41000,merchant:'UPI REV MAPLE STORE',
    renamed:true,earlier:['Refund','Maple Refund']}]);
  // An exact match is reported once, as the stronger case.
  assert.deepEqual(found([base]).map(r=>r.renamed),[false]);
  // A second copy inside the same file becomes an exact repeat.
  assert.deepEqual(found([renamed,renamed]).map(r=>r.renamed),[true,false]);
  for(const change of [{amount:'410.01'},{date:'2026-06-07'},{amount:'5'},{amount:'6'}])
    assert.deepEqual(found([{...renamed,...change}]),[]);
  // Two shops refunding the same amount in one statement are two bank rows.
  assert.deepEqual(found([{...base,amount:'99',merchant:'A'},{...base,amount:'99',merchant:'B'}]),[]);
});

function page(hash='') {
  class Node {
    value=''; style={}; files=[]; children=[];
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=items;}
    setAttribute(k,v){this[k]=v;}
    showModal(){this.open=true;}
    close(){this.open=false;this.onclose?.();}
    reset(){}
  }
  const ids=Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],new Node()]));
  const document={getElementById:id=>ids[id],querySelectorAll:()=>[],createElement:()=>new Node()};
  const prompt={accept:true,message:''};
  const ctx=vm.createContext({location:{hash},document, Node, Option:Node, structuredClone,
    confirm:text=>{prompt.message=text;return prompt.accept;}});
  vm.runInContext(scripts.join('\n'),ctx);
  const action=name=>ids.detailActions.children.find(b=>b.textContent===name);
  function view(id) {
    const buttons=ids.body.children.map(row=>row.children.at(-1).children[0]);
    buttons.find(b=>b['aria-label']==='View '+id).onclick();
  }
  return {ids,ctx,prompt,view,action};
}

test('renumbered statement credit warns before append, cancel preserves the plan',async()=>{
  const {ids,ctx,prompt}=page();
  ids.blank.onclick();
  ids.asOf.value='2026-07-20'; ids.asOf.onchange();
  async function append(record) {
    ids.upload.onclick();
    ids.format.value='append';ids.format.onchange();
    ids.source.value='record,date,description,debit,credit\n'+record+',2026-06-06,Refund,0,410';
    await ids.load.onclick();
  }
  await append(7);
  assert.doesNotMatch(prompt.message,/duplicate/);
  assert.equal(vm.runInContext('data.pending',ctx),41000);
  prompt.accept=false;
  await append(2);
  assert.match(prompt.message,/Possible duplicate credits \(1\).*2026-06-06.*₹410.00/s);
  assert.equal(ids.importer.open,true);
  assert.equal(vm.runInContext('data.pending',ctx),41000);
  prompt.accept=true;
  await ids.load.onclick();
  assert.equal(vm.runInContext('data.pending',ctx),82000);
  assert.equal(vm.runInContext('data.unlinked.length',ctx),2);
  await append(2);
  assert.match(ids.loadError.textContent,/unique ID/);
  assert.equal(vm.runInContext('data.pending',ctx),82000);
});

test('a credit renamed between two exports warns with both names, cancel preserves the plan',async()=>{
  const {ids,ctx,prompt}=page();
  ids.blank.onclick();
  ids.asOf.value='2026-07-20'; ids.asOf.onchange();
  async function append(rows) {
    ids.upload.onclick();
    ids.format.value='append';ids.format.onchange();
    ids.source.value='record,date,description,debit,credit\n'+rows.join('\n');
    await ids.load.onclick();
  }
  await append(['7,2026-06-06,Refund,0,410']);
  prompt.accept=false;
  await append(['2,2026-06-06,UPI REV MAPLE STORE,0,410','3,2026-06-08,Interest,0,12']);
  assert.match(prompt.message,/different name \(1\).*2026-06-06 · ₹410\.00 · UPI REV MAPLE STORE \/ earlier Refund\n/s);
  assert.doesNotMatch(prompt.message,/Possible duplicate credits/);
  assert.match(prompt.message,/Append 2 unlinked credits/);
  assert.equal(ids.importer.open,true);
  assert.equal(vm.runInContext('data.pending',ctx),41000);
  prompt.accept=true;
  await ids.load.onclick();
  assert.equal(vm.runInContext('data.pending',ctx),83200);
  // Both kinds of evidence stay separate in one message.
  await append(['8,2026-06-06,refund,0,410','9,2026-06-06,Another name,0,410']);
  assert.match(prompt.message,/duplicate credits \(1\).*different name \(1\).*Another name \/ earlier Refund \+1/s);
});

test('a covered claim can reopen without replacing its two original credits',()=>{
  const {ids,ctx,view,action}=page();
  view('R-102');
  assert.equal(action('Add credit'),undefined);
  assert.ok(action('Add reversal'));
  action('Add reversal').onclick();
  assert.equal(ids.f_type.value,'reversal');
  assert.equal(ids.f_claim_id.value,'R-102');
  assert.equal(ids.f_claim_id.required,true);
  assert.equal(ids.f_merchant.value,'Meadow Store');
  assert.equal(ids.f_amount.value,'');
  assert.equal(ids.f_date.value,sample.asOf);
  ids.f_id.value='V-1';
  ids.f_amount.value='100.25';
  ids.entry.onsubmit({preventDefault(){}});
  assert.equal(ids.edit.open,false);
  assert.equal(vm.runInContext('data.open',ctx),379025);
  assert.equal(vm.runInContext('data.late',ctx),230025);
  assert.equal(vm.runInContext('data.pending',ctx),348000);
  assert.match(vm.runInContext('engine.report(model)',ctx),/1249.5,1149.25,100.25,0,"","Overdue","C-2 \| C-3 \| V-1"/);
  view('R-102');
  assert.match(ids.draft.value,/remaining ₹100\.25/);
});

test('a partial refund never defaults a reversal to the unpaid amount',()=>{
  const {ids,view,action}=page();
  view('R-101');
  assert.ok(action('Add reversal'));
  action('Add reversal').onclick();
  assert.equal(ids.f_amount.value,'');
  ids.edit.close();
  view('R-101');
  action('Add credit').onclick();
  assert.equal(ids.f_amount.value,'2200.00');
  ids.f_type.value='reversal';ids.f_type.onchange();
  assert.equal(ids.f_amount.value,'');
  assert.match(ids.entryHint.textContent,/taken back/);
});

test('future and excessive reversals keep the plan intact, full reversal removes the action',()=>{
  const {ids,ctx,view,action}=page();
  view('R-103');
  assert.equal(action('Add reversal'),undefined);
  ids.detail.close();
  view('R-101');
  assert.ok(action('Add reversal'));
  action('Add reversal').onclick();
  const before=vm.runInContext('JSON.stringify(model)',ctx);
  ids.f_id.value='V-2';
  for(const [date,amount,error] of [
    ['2026-07-21','1',/after the review/],
    ['2026-07-04','1',/reverses more/],
    ['2026-07-20','3000.01',/reverses more/]
  ]) {
    ids.f_date.value=date;ids.f_amount.value=amount;
    ids.entry.onsubmit({preventDefault(){}});
    assert.match(ids.editError.textContent,error);
    assert.equal(ids.edit.open,true);
    assert.equal(vm.runInContext('JSON.stringify(model)',ctx),before);
  }
  ids.f_amount.value='3000';
  ids.entry.onsubmit({preventDefault(){}});
  assert.equal(ids.edit.open,false);
  view('R-101');
  assert.equal(action('Add reversal'),undefined);
  assert.ok(action('Add credit'));
});

test('switching entry type preserves an amount typed by the user',()=>{
  const {ids,view,action}=page();
  view('R-101');
  action('Add credit').onclick();
  ids.f_amount.value='50.25';ids.f_amount.oninput();
  ids.f_type.value='reversal';ids.f_type.onchange();
  assert.equal(ids.f_amount.value,'50.25');
  assert.equal(ids.f_claim_id.value,'R-101');
});

test('split demo shows both alternatives and preserves the outstanding balance',()=>{
 const d=analyse(lib.splitExample()), before=JSON.stringify(d);
 const p=lib.splitPairs(d.claims[0],d.unlinked);
 assert.equal(p.count,2);
 assert.equal(d.open,85000);
 for(const [a,b] of p.examples){
   assert.notEqual(a.id,b.id);
   assert.equal(a.amount+b.amount,85000);
 }
 assert.equal(JSON.stringify(d),before);
});
test('pairing excludes old, linked, reversed and different-merchant entries',()=>{
 const d=analyse(lib.splitExample()), a=d.unlinked[0], b=d.unlinked[1];
 const invalid=[{...b,date:d.claims[0].date-1},{...b,link:'R-104'},{...b,type:'reversal'},{...b,merchant:'Other'}];
 assert.equal(lib.splitPairs(d.claims[0],[a,...invalid]).count,0);
});
test('equal amounts require distinct credits and large sets keep five examples',()=>{
 const d=analyse(lib.splitExample()), half={...d.unlinked[0],amount:42500};
 assert.equal(lib.splitPairs(d.claims[0],[half]).count,0);
 const p=lib.splitPairs(d.claims[0],Array.from({length:10},(_,i)=>({...half,id:String(i)})));
 assert.equal(p.count,45); assert.equal(p.examples.length,5);
});

test('split demo deep link opens the review without clearing the claim',()=>{
 const {ids,ctx}=page('#split-demo');
 assert.equal(ids.detail.open,true);
 assert.match(ids.splits.children[0].textContent,/2 possible pairs/);
 assert.equal(vm.runInContext('data.open',ctx),85000);
});
