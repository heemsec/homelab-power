'use strict';
(() => {
const M=window.PowerMath, $=id=>document.getElementById(id), STORE='homelab-power-v1';
const regions=window.RegionRates.regions;
const currencies=['USD','EUR','GBP','CAD','AUD','JPY','INR'];
const num=(v,lo,hi,fallback=0)=>Number.isFinite(M.parse(v))?M.clamp(v,lo,hi):fallback;
let nextId=Date.now();
const uid=()=>`d${nextId++}`;
const presets={pi:['Raspberry Pi (estimate)',3,8],mini:['Mini PC (estimate)',8,35],rack:['Rack server (estimate)',120,280],nas:['NAS (estimate)',35,57],switch:['Network switch (estimate)',8,15],blank:['Custom device',0,0]};
const presetTypes={pi:'pi',mini:'proxmox-node',rack:'proxmox-node',nas:'nas',switch:'switch'};
function makeDevice(kind){const p=presets[kind]||presets.blank;const drives=num($('drives').value,0,48,4);const device={id:uid(),name:kind==='nas'?`NAS, ${drives} drives (estimate)`:p[0],idle:kind==='nas'?15+drives*5:p[1],load:kind==='nas'?25+drives*8:p[2],loadPct:20,hours:24,start:0,selected:true};if(presetTypes[kind])device.type=presetTypes[kind];return device;}
function defaults(){return {version:1,region:null,currency:'USD',rate:.20,tou:false,offRate:.15,peakRate:.35,peakStart:16,peakEnd:21,offStart:0,offEnd:7,periods:[],consolidateWatts:55,replacementWatts:25,price:350,voltageMode:'120',voltage:120,breaker:15,devices:[makeDevice('rack'),makeDevice('nas'),makeDevice('mini'),makeDevice('switch'),makeDevice('pi')],ups:[],notebookSync:''};}
function cleanStateUps(list){if(!Array.isArray(list))return [];return list.slice(0,20).map(u=>{if(!u||typeof u!=='object')return null;const name=String(u.name||'Battery').replace(/[<>]/g,'').slice(0,100)||'Battery';const id=/^[A-Za-z0-9_-]{1,80}$/.test(String(u.id||''))?String(u.id):uid();const hostIds=Array.isArray(u.hostIds)?u.hostIds.map(String).filter(x=>/^[A-Za-z0-9_-]{1,80}$/.test(x)).slice(0,100):[];return {id,name,model:String(u.model||'').replace(/[<>]/g,'').slice(0,80),va:num(u.va,0,100000,0),watts:num(u.watts,0,100000,0),batteryWh:num(u.batteryWh,0,100000,0),hostIds};}).filter(Boolean);}
function normalize(raw){
 if(!raw||typeof raw!=='object'||raw.version!==1||!Array.isArray(raw.devices)||raw.devices.length>100)throw Error('Invalid calculator data');
 const s={version:1,region:null,currency:currencies.includes(raw.currency)?raw.currency:'USD',tou:raw.tou===true};
 for(const key of ['rate','offRate','peakRate'])s[key]=num(raw[key],0,1000,.2);
 for(const key of ['peakStart','peakEnd','offStart','offEnd'])s[key]=num(raw[key],0,23.99);
 for(const key of ['consolidateWatts','replacementWatts'])s[key]=num(raw[key],0,100000);
 s.price=num(raw.price,0,1e9);
 s.periods=M.cleanPeriods(raw.periods);
 s.region=regions.some(r=>r.id===raw.region&&r.currency===s.currency&&r.rate===s.rate)&&!s.tou?raw.region:null;
 const eu=!!(s.region&&!String(s.region).startsWith('US'));
 s.voltageMode=raw.voltageMode==='120'||raw.voltageMode==='230'||raw.voltageMode==='custom'?raw.voltageMode:(eu?'230':'120');
 s.voltage=s.voltageMode==='120'?120:s.voltageMode==='230'?230:num(raw.voltage,50,480,eu?230:120);
 s.breaker=raw.breaker==null?(s.voltage>=200?16:15):num(raw.breaker,1,200,15);
 const ids=new Set();
 s.devices=raw.devices.map(d=>{if(!d||typeof d!=='object')throw Error('Invalid device');let id=String(d.id??'');if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id))id=uid();ids.add(id);const device={id,name:String(d.name??'Device').slice(0,100),idle:num(d.idle,0,100000),load:num(d.load,0,100000),loadPct:num(d.loadPct,0,100),hours:num(d.hours,0,24),start:num(d.start,0,23.99),selected:d.selected===true,...(Object.hasOwn(d,'separateWeekend')?{separateWeekend:d.separateWeekend===true,weekendHours:num(d.weekendHours??d.hours,0,24),weekendStart:num(d.weekendStart??d.start,0,23.99)}:{})};const link=String(d.linkId||'');if(/^[a-zA-Z0-9_-]{1,80}$/.test(link))device.linkId=link;const part=String(d.partId||'');if(/^[\w.-]{1,120}$/.test(part))device.partId=part;if(['router','switch','firewall','proxmox-node','vm','lxc','pi','nas','other'].includes(d.type))device.type=d.type;if(d.linked===true)device.linked=true;const stamp=String(d.updatedAt||'');if(stamp&&stamp.length<=40&&!/[<>]/.test(stamp))device.updatedAt=stamp;return device;});s.ups=cleanStateUps(raw.ups);s.notebookSync=typeof raw.notebookSync==='string'?raw.notebookSync.slice(0,20000):'';return s;
}
function encode(s){const bytes=new TextEncoder().encode(JSON.stringify(s));return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function decode(hash){if(hash.length>100000)throw Error('Link too large');let str=hash.replace(/^#s=/,'').replace(/-/g,'+').replace(/_/g,'/');return normalize(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(str),c=>c.charCodeAt(0)))));}
let state,loadMessage='',stateOrigin='demo';
try { if(location.hash.startsWith('#s=')){state=decode(location.hash);stateOrigin='share';} }catch {loadMessage='That share link didn\'t load. Opened your saved lab instead.';}
if(!state){try{const saved=localStorage.getItem(STORE);if(saved){state=normalize(JSON.parse(saved));stateOrigin='saved';}}catch{loadMessage=loadMessage||'Couldn\'t read the saved lab, so the demo is loaded.';}}
if(!state)state=defaults();
applySettingsDefaults();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function numLocale(){try{const s=JSON.parse(localStorage.getItem('homelab-power-settings-v1')||'null');if(s?.numberFormat==='us')return 'en-US';if(s?.numberFormat==='eu')return 'de-DE';}catch{}return undefined;}
const money=v=>new Intl.NumberFormat(numLocale(),{style:'currency',currency:state.currency,maximumFractionDigits:2}).format(v);
const number=(v,digits=2)=>new Intl.NumberFormat(numLocale(),{maximumFractionDigits:digits}).format(v);
let toastTimer;
function toast(text){const el=$('toast');el.textContent=text;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.style.display='none';},3000);}
$('toast').addEventListener('click',()=>{clearTimeout(toastTimer);$('toast').style.display='none';});
const SAVE_PAUSE=400;
let saveTimer=0;
function writeState(){
 saveTimer=0;
 if(notebookPreview)return;
 let local=true;try{localStorage.setItem(STORE,JSON.stringify(state));}catch{local=false;}
 $('saveStatus').textContent=local?'Saved on this device.':'Couldn\'t save on this device. Copy a share link so you don\'t lose it.';
}
// Typing updates memory and the share hash immediately. localStorage waits until typing pauses. Closing, hiding, or leaving the tab flushes that same write.
function flushState(){if(!saveTimer)return;clearTimeout(saveTimer);writeState();}
let notebookHold=location.hash.startsWith('#p='),notebookPreview=false,notebookSnapshot=null,notebookPayload=null;
function persist(){
 if(!notebookHold){try{history.replaceState(null,'',`${location.pathname}${location.search}#s=${encode(state)}`);}catch{/* Share still works. */}}
 window.dispatchEvent(new Event('power:change'));
 clearTimeout(saveTimer);saveTimer=setTimeout(writeState,SAVE_PAUSE);
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushState();});
window.addEventListener('pagehide',flushState);
function applySettingsDefaults(){
 if(stateOrigin!=='demo')return;
 let s;try{s=JSON.parse(localStorage.getItem('homelab-power-settings-v1')||'null');}catch{return;}
 if(!s||s.version!==1)return;
 if(['USD','EUR','GBP','CAD','AUD','JPY','INR'].includes(s.currency))state.currency=s.currency;
 if(Number.isFinite(+s.rate))state.rate=num(+s.rate,0,1000,state.rate);
 if(s.voltageMode==='230'){state.voltageMode='230';state.voltage=230;state.breaker=16;}
 else if(s.voltageMode==='custom'){state.voltageMode='custom';state.voltage=num(s.voltage,50,480,120);}
 else if(s.voltageMode==='120'){state.voltageMode='120';state.voltage=120;state.breaker=15;}
}
function renderInputs(){
 for(const key of ['currency','rate','offRate','peakRate','peakStart','peakEnd','offStart','offEnd','consolidateWatts','replacementWatts','price'])$(key).value=state[key];
 $('tou').checked=state.tou;renderRegion();toggleRates();renderDevices();renderResults();
}
function proOn(){const E=window.PowerEntitlement;if(E&&E.usesStore&&E.usesStore())return E.hasPro();try{if(localStorage.getItem('homelab-power-preview-pro')==='true')return true;}catch{}return !!(E&&E.hasPro());}
function billingState(){return proOn()?state:{...state,tou:false};}
function touMessage(){const issues=M.touIssues(state.periods||[]);if(!state.periods?.length)return '';if(issues.overlaps.length)return `Those periods overlap on ${issues.overlaps[0].day}. The first one in the list wins for the shared hours.`;if(issues.gaps.length)return `Some ${issues.gaps[0].day} hours aren't in a period, so they use the flat rate.`;return 'Every hour is covered, with no overlaps.';}
function renderTou(){const extra=$('touExtra');if(!extra)return;extra.hidden=!state.tou;$('touProNote').textContent=proOn()?'A list of periods replaces the single peak window. Leave the list empty and the peak fields above are what the bill uses.':'Time-of-use is a Pro extra. The bill stays on your flat rate. Periods you set here are kept for when Pro is on.';$('touIssues').textContent=touMessage();$('touPeriods').innerHTML=(state.periods||[]).map((p,i)=>`<div class="settings-grid"><label>Name<input data-period-index="${i}" data-period-key="name" type="text" maxlength="40" value="${esc(p.name)}"></label><label>Price per kWh<input data-period-index="${i}" data-period-key="price" type="text" inputmode="decimal" value="${p.price}"></label><label>Starts<input data-period-index="${i}" data-period-key="start" type="text" inputmode="decimal" value="${p.start}" ${p.allDay?'disabled':''}></label><label>Ends<input data-period-index="${i}" data-period-key="end" type="text" inputmode="decimal" value="${p.end}" ${p.allDay?'disabled':''}></label><label>Days<select data-period-index="${i}" data-period-key="days"><option value="all"${p.days==='all'?' selected':''}>Every day</option><option value="weekday"${p.days==='weekday'?' selected':''}>Weekdays</option><option value="weekend"${p.days==='weekend'?' selected':''}>Weekends</option></select></label><label class="toggle"><input data-period-index="${i}" data-period-key="allDay" type="checkbox"${p.allDay?' checked':''}> All day</label><button type="button" class="quiet" data-period-remove="${i}">Remove period</button></div>`).join('');}
function toggleRates(){$('flatField').hidden=state.tou;document.querySelectorAll('.touField').forEach(el=>el.hidden=!state.tou);renderTou();}
function deviceInput(d,key,label,max,step='1'){return `<input data-id="${d.id}" data-key="${key}" aria-label="${esc(label)} for ${esc(d.name)}" type="text" inputmode="decimal" data-min="0" data-max="${max}" value="${d[key]}">`;}
function wasteText(d){const flags=window.PowerShare.wasteFlags(d);const bits=[];if(flags.includes('high-idle'))bits.push('Idle looks high for a machine like this.');if(flags.includes('low-use'))bits.push('This one is barely on. It might belong on another box.');return bits.join(' ');}
function renderDevices(){
 const rows=state.devices.map(d=>{const note=wasteText(d);return `<tr><td class="hit"><input data-id="${d.id}" data-key="selected" type="checkbox" aria-label="Include ${esc(d.name)} in ways to save" ${d.selected?'checked':''}></td><td><input data-id="${d.id}" data-key="name" aria-label="Name of this device" type="text" maxlength="100" value="${esc(d.name)}">${note?`<span class="waste-note">${esc(note)}</span>`:''}</td><td>${deviceInput(d,'idle','Idle watts',100000,'.1')}</td><td>${deviceInput(d,'load','Load watts',100000,'.1')}</td><td>${deviceInput(d,'loadPct','Percent of time at load',100,'.1')}</td><td>${deviceInput(d,'hours','Hours on per day',24,'.5')}</td><td>${deviceInput(d,'start','Hour it starts',23.99,'.5')}</td><td class="avg" data-avg="${d.id}">${number(M.watts(d),1)}</td><td><button class="remove" data-remove="${d.id}" aria-label="Remove ${esc(d.name)}">Remove</button></td></tr>`;}).join('')||'<tr><td colspan="9" class="help">Nothing here yet. Add a preset, or start with a blank device.</td></tr>';
 $('devices').innerHTML=rows;
 const cards=$('deviceCards');
 if(!cards)return;
 cards.innerHTML=state.devices.map(d=>{const note=wasteText(d);return `<article class="gear-card"><button type="button" class="part-summary" data-gear-expand="${d.id}" aria-expanded="false"><b>${esc(d.name)}</b><span class="part-watts">${number(M.watts(d),1)} W avg</span></button>${note?`<p class="waste-note">${esc(note)}</p>`:''}<div class="part-edit" hidden><label class="hit"><input data-id="${d.id}" data-key="selected" type="checkbox" ${d.selected?'checked':''}> Include in ways to save</label><label>Name<input data-id="${d.id}" data-key="name" type="text" maxlength="100" value="${esc(d.name)}"></label><label>Idle watts${deviceInput(d,'idle','Idle watts',100000,'.1')}</label><label>Load watts${deviceInput(d,'load','Load watts',100000,'.1')}</label><label>At load %${deviceInput(d,'loadPct','Percent of time at load',100,'.1')}</label><label>Hours per day${deviceInput(d,'hours','Hours on per day',24,'.5')}</label><label>Starts at${deviceInput(d,'start','Hour it starts',23.99,'.5')}</label><p class="help">Average <span data-avg="${d.id}">${number(M.watts(d),1)}</span> W</p><button class="remove" type="button" data-remove="${d.id}">Remove ${esc(d.name)}</button></div></article>`;}).join('')||'<p class="help">Nothing here yet. Add a preset, or start with a blank device.</p>';
 renderSyncPrompt();
 renderLabUps();
}
document.body.addEventListener('click',e=>{const btn=e.target.closest('[data-gear-expand]');if(!btn)return;const edit=btn.parentElement.querySelector('.part-edit');if(!edit)return;const open=edit.hidden;edit.hidden=!open;btn.setAttribute('aria-expanded',open?'true':'false');});
function savingResult(id,scenario,baseline,extra=''){
 const delta=baseline.cost-scenario.cost;
 const deltaKwh=baseline.kwh-scenario.kwh;
 $(id).innerHTML=`<strong class="${delta< -1e-9?'warning':''}">${money(Math.abs(delta)*365)} / year</strong><span>${delta< -1e-9?'Costs more':delta>1e-9?'You\'d save':'No change'}, ${number(Math.abs(deltaKwh)*365)} kWh ${deltaKwh<0?'more':'less'}</span><span>Yearly total ${money(scenario.cost*365)}</span>${extra}`;
}
function renderCircuit(){
 const preset=state.voltageMode==='230'?'230':state.voltageMode==='custom'?'custom':'120';
 const presetEl=$('voltagePreset');
 if(document.activeElement!==presetEl)presetEl.value=preset;
 $('voltageCustomField').hidden=preset!=='custom';
 if(document.activeElement!==$('voltage'))$('voltage').value=state.voltage;
 const choices=state.voltage>=200?[10,16]:[15,20];
 const breakerEl=$('breakerPreset');
 const sig=choices.join(',');
 if(breakerEl.dataset.choices!==sig){
  breakerEl.innerHTML=choices.map(a=>`<option value="${a}">${a} A</option>`).join('')+'<option value="custom">Custom amps</option>';
  breakerEl.dataset.choices=sig;
 }
 if(document.activeElement!==breakerEl)breakerEl.value=choices.includes(state.breaker)?String(state.breaker):'custom';
 $('breakerCustomField').hidden=breakerEl.value!=='custom';
 if(document.activeElement!==$('breaker'))$('breaker').value=state.breaker;
 const volts=state.voltage;
 const rows=state.devices.map(d=>({name:d.name,watts:d.load,amps:d.load/volts}));
 const watts=rows.reduce((a,r)=>a+r.watts,0),amps=watts/volts,limit=state.breaker*0.8,over=amps>limit+1e-9,heavy=!over&&amps>state.breaker*0.5;
 const level=over?'over':heavy?'heavy':'ok';
 $('circuitStats').innerHTML=`<article class="circuit-stat load-${level}"><p>Load watts combined</p><strong>${number(watts,1)} W</strong></article><article class="circuit-stat load-${level}"><p>Amps at load</p><strong>${number(amps,2)} A</strong></article><article class="circuit-stat"><p>80% of a ${esc(number(state.breaker,2))} A breaker</p><strong>${number(limit,2)} A</strong></article>`;
 const status=$('circuitStatus');
 status.className=over?'circuit-warning load-over':heavy?'circuit-ok load-heavy':'circuit-ok load-ok';
 status.dataset.amps=String(amps);status.dataset.limit=String(limit);status.dataset.over=String(over);status.dataset.level=level;status.dataset.watts=String(watts);status.dataset.voltage=String(volts);status.dataset.breaker=String(state.breaker);
 status.innerHTML=over
  ?`<strong>Over the limit.</strong> ${esc(number(amps,2))} A at load is past 80% of this breaker (${esc(number(limit,2))} A on a ${esc(number(state.breaker,2))} A breaker). Load watts are what trip it. The bill doesn't change.`
  :heavy
  ?`<strong>Getting close.</strong> ${esc(number(amps,2))} A at load is over half of this ${esc(number(state.breaker,2))} A breaker, and still under the 80% line (${esc(number(limit,2))} A).`
  :`<strong>Under the limit.</strong> ${esc(number(amps,2))} A at load, and 80% of this ${esc(number(state.breaker,2))} A breaker is ${esc(number(limit,2))} A. Checked with load watts, not the average the bill uses.`;
 $('circuitRows').innerHTML=rows.length?`<div class="table-scroll" tabindex="0" role="region" aria-label="Amps at load for each device"><table class="amp-table"><caption class="sr-only">Amps at load for each device. That's load watts divided by the mains voltage.</caption><thead><tr><th scope="col">Device</th><th scope="col">Load W</th><th scope="col">Amps</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${number(r.watts,1)}</td><td>${number(r.amps,2)} A</td></tr>`).join('')}</tbody></table></div>`:'<p class="help empty-hint">Add a device and the amps show up here.</p>';
}
function renderResults(){
 renderCircuit();
 const base=M.integrate(state.devices,billingState()), periods=[['Per day',1],['Per month',M.MONTH_DAYS],['Per year',365]];
 const idleW=state.devices.reduce((a,d)=>a+(+d.idle||0),0),avgW=state.devices.reduce((a,d)=>a+M.watts(d),0);
 $('heatLine').textContent=`Idle is about ${number(M.btuPerHour(idleW),1)} BTU/hr, and the average mix is about ${number(M.btuPerHour(avgW),1)}. One watt is 3.412 BTU/hr.`;
 $('totals').innerHTML=periods.map(([label,days])=>`<article class="total-card"><p>${label}</p><strong>${money(base.cost*days)}</strong><p class="energy">${number(base.kwh*days)} kWh</p></article>`).join('');
 const items=base.devices.map((r,i)=>({...r,name:state.devices[i].name}));
 $('costRows').innerHTML=items.map(d=>`<tr><td>${esc(d.name)}</td>${periods.map(([,days])=>`<td>${money(d.cost*days)}<span>${number(d.kwh*days)} kWh</span></td>`).join('')}</tr>`).join('')||'<tr><td colspan="4" class="empty-hint">Add a device and its cost shows up here.</td></tr>';
 const sorted=[...items].sort((a,b)=>b.cost-a.cost),max=sorted[0]?.cost||1;
 $('breakdown').innerHTML=sorted.map(d=>`<div class="bar-item"><div class="bar-label"><span>${esc(d.name)}</span><span>${money(d.cost*365)} (${base.cost?number(d.cost/base.cost*100,0):0}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:${d.cost/max*100}%"></div></div></div>`).join('')||'<p class="help empty-hint">Add a device and the breakdown shows up here.</p>';
  const selected=state.devices.filter(d=>d.selected).length;$('selection').textContent=selected?`${selected} device${selected===1?'':'s'} checked`:'None checked';
  if(!selected){for(const id of ['shutdownResult','consolidateResult','replacementResult'])$(id).innerHTML='<span class="empty-hint">Check at least one device to see what you might save.</span>';}
  else{
    const shutdown=M.integrate(state.devices,state,{shutdown:true,offStart:state.offStart,offEnd:state.offEnd});
    const consolidate=M.integrate(state.devices,state,{replacement:true,replacementWatts:state.consolidateWatts});
    const replacement=M.integrate(state.devices,state,{replacement:true,replacementWatts:state.replacementWatts});
    savingResult('shutdownResult',shutdown,base);
    savingResult('consolidateResult',consolidate,base);
    const payback=M.payback(state.price,base.cost-replacement.cost);
    const paybackText=payback===null?'Energy savings never cover this':state.price===0?'Nothing to buy, so it\'s paid for now':`Pays for itself in ${number(payback,1)} months (${number(payback/12,1)} ${number(payback/12,1)==='1'?'year':'years'})`;
    savingResult('replacementResult',replacement,base,`<span>${paybackText}</span>`);
  }
  const tabs=window.HomelabSubtabs; if(tabs){const n=state.devices.length; tabs.setSummary('devices', n?`${n} device${n===1?'':'s'}`:'No devices yet'); tabs.setSummary('costs', `${money(base.cost*365)} a year`);}
}
const topLimits={rate:[0,1000],offRate:[0,1000],peakRate:[0,1000],peakStart:[0,23.99],peakEnd:[0,23.99],offStart:[0,23.99],offEnd:[0,23.99],consolidateWatts:[0,100000],replacementWatts:[0,100000],price:[0,1e9]};
for(const [key,[min,max]] of Object.entries(topLimits)){
 $(key).addEventListener('input',()=>{state[key]=num($(key).value,min,max);if(['rate','offRate','peakRate'].includes(key)){state.region=null;renderRegion();}renderResults();persist();});
 $(key).addEventListener('change',()=>{$(key).value=state[key];});
}
$('currency').addEventListener('change',()=>{state.currency=$('currency').value;state.region=null;renderRegion();renderResults();persist();});
$('tou').addEventListener('change',()=>{state.tou=$('tou').checked;state.region=null;renderRegion();toggleRates();renderResults();persist();if(state.tou&&!proOn())toast('Time-of-use is a Pro extra. The bill stays on your flat rate, and these periods are kept.');});
function applyPeriodEdit(el){const i=+el.dataset.periodIndex,key=el.dataset.periodKey,p=state.periods?.[i];if(!p||!key)return;if(key==='name')p.name=el.value.slice(0,40);else if(key==='price')p.price=num(el.value,0,1000,0);else if(key==='start'||key==='end')p[key]=num(el.value,0,23.99,0);else if(key==='days')p.days=['all','weekday','weekend'].includes(el.value)?el.value:'all';else if(key==='allDay')p.allDay=el.checked;$('touIssues').textContent=touMessage();renderResults();persist();}
$('touPeriods').addEventListener('input',e=>{if(e.target.dataset.periodKey&&e.target.dataset.periodKey!=='days'&&e.target.dataset.periodKey!=='allDay')applyPeriodEdit(e.target);});
$('touPeriods').addEventListener('change',e=>{if(e.target.dataset.periodKey){applyPeriodEdit(e.target);if(e.target.dataset.periodKey==='allDay'||e.target.dataset.periodKey==='days')renderTou();}});
$('touPeriods').addEventListener('click',e=>{const btn=e.target.closest('[data-period-remove]');if(!btn)return;state.periods.splice(+btn.dataset.periodRemove,1);renderTou();renderResults();persist();});
function usePeriods(periods){state.periods=M.cleanPeriods(periods);state.tou=true;state.region=null;renderInputs();persist();if(!proOn())toast('Saved on this device. The bill stays on the flat rate until Pro is on.');}
$('addPeriod').addEventListener('click',()=>{state.periods=state.periods||[];if(state.periods.length>=8){toast('Eight periods is the cap.');return;}state.periods.push({id:`p${Date.now()}`,name:'Off-peak',price:state.offRate,start:0,end:7,days:'all',allDay:false});state.tou=true;renderInputs();persist();});
$('examplePeak').addEventListener('click',()=>usePeriods([{id:'peak',name:'Peak',price:.4,start:16,end:21,days:'weekday'},{id:'off',name:'Off-peak',price:.1,start:21,end:16,days:'weekday'},{id:'weekend',name:'Weekend off-peak',price:.1,start:0,end:0,days:'weekend',allDay:true}]));
$('exampleShoulder').addEventListener('click',()=>usePeriods([{id:'peak',name:'Peak',price:.4,start:16,end:21,days:'weekday'},{id:'shoulder-day',name:'Shoulder',price:.22,start:7,end:16,days:'weekday'},{id:'shoulder-eve',name:'Shoulder evening',price:.22,start:21,end:23,days:'weekday'},{id:'off',name:'Off-peak',price:.12,start:23,end:7,days:'weekday'},{id:'weekend',name:'Weekend off-peak',price:.12,start:0,end:0,days:'weekend',allDay:true}]));
$('preset').addEventListener('change',()=>{$('driveLabel').hidden=$('preset').value!=='nas';});
$('add').addEventListener('click',()=>{if(state.devices.length>=100){toast('100 devices is the cap.');return;}state.devices.push(makeDevice($('preset').value));renderDevices();renderResults();persist();$('devices').querySelector('tr:last-child [data-key="name"]').focus();});
const deviceMax={idle:100000,load:100000,loadPct:100,hours:24,start:23.99};
function onDeviceInput(e){const el=e.target,d=state.devices.find(d=>d.id===el.dataset.id);if(!d)return;const key=el.dataset.key;if(key==='name'){d.name=el.value.slice(0,100);}else if(key==='selected')d.selected=el.checked;else if(key in deviceMax)d[key]=num(el.value,0,deviceMax[key]);else return;document.querySelectorAll(`[data-avg="${d.id}"]`).forEach(node=>{node.textContent=number(M.watts(d),1);});renderSyncPrompt();if(!(document.activeElement&&document.activeElement.closest&&document.activeElement.closest('#labUpsList')))renderLabUps();renderResults();persist();}
function onDeviceChange(e){const el=e.target,d=state.devices.find(d=>d.id===el.dataset.id);if(d&&el.dataset.key in deviceMax)el.value=d[el.dataset.key];}
function onDeviceClick(e){const button=e.target.closest('[data-remove]');if(!button)return;const index=state.devices.findIndex(d=>d.id===button.dataset.remove);state.devices=state.devices.filter(d=>d.id!==button.dataset.remove);renderDevices();renderResults();persist();($('add')).focus();}
$('devices').addEventListener('input',onDeviceInput);
$('deviceCards').addEventListener('input',onDeviceInput);
$('devices').addEventListener('change',onDeviceChange);
$('deviceCards').addEventListener('change',onDeviceChange);
$('devices').addEventListener('click',onDeviceClick);
$('deviceCards').addEventListener('click',onDeviceClick);
$('reset').addEventListener('click',()=>{if(!confirm('Swap this for the demo devices and the default rates?'))return;state=defaults();renderInputs();persist();toast('Demo\'s loaded again.');});
$('share').addEventListener('click',async()=>{const url=new URL(location.href);url.hash=`s=${encode(state)}`;try{history.replaceState(null,'',url.href);}catch{}try{await navigator.clipboard.writeText(url.href);toast('Link copied. It includes your device names and settings.');}catch{toast('Couldn\'t copy it. Grab the URL from the address bar.');}});
function labTitle(){try{const raw=JSON.parse(localStorage.getItem('homelab-power-profiles-v1')||'null');const active=raw?.profiles?.find(p=>p.id===raw.activeId);if(active?.name)return String(active.name).slice(0,60);}catch{}return 'My lab';}
function notebookPayloadFromLab(){const now=new Date().toISOString();const devices=state.devices.slice(0,100).map(d=>{const row={id:d.linkId||d.id,name:String(d.name||'Device').slice(0,100),idleW:d.idle,typicalW:d.load,qty:1,updatedAt:d.updatedAt||now};if(d.partId)row.partId=d.partId;if(d.type)row.type=d.type;if(d.linked)row.linked=true;return row;});const payload={v:1,source:'homelab-power',name:labTitle(),voltageMode:state.voltageMode,voltage:state.voltage,breaker:state.breaker,rate:state.rate,updatedAt:now,devices};if(state.ups?.length)payload.ups=state.ups.map(u=>({id:u.id,name:u.name,model:u.model,va:u.va,watts:u.watts,batteryWh:u.batteryWh,hostIds:u.hostIds}));return payload;}
function listIsLinked(){return state.devices.some(d=>d.linked)||!!state.notebookSync;}
async function sendLab(resync){if(resync&&!proOn()){toast(proNote());return;}try{await window.PowerShare.sendToNotebook(notebookPayloadFromLab());const now=new Date().toISOString();for(const d of state.devices){d.linked=true;d.updatedAt=now;if(!d.linkId)d.linkId=d.id;}state.notebookSync=window.PowerShare.deviceFingerprint(state.devices);renderDevices();persist();toast(resync?'Updated the linked machines in Homelab Notebook.':'Opened Homelab Notebook in your browser.');}catch(err){toast(err.message||'Couldn\'t open Homelab Notebook.');}}
$('sendNotebook').addEventListener('click',()=>sendLab(listIsLinked()));
$('syncNotebook')?.addEventListener('click',()=>sendLab(true));
function renderSyncPrompt(){const el=$('syncPrompt');if(!el)return;const linked=state.devices.some(d=>d.linked)&&state.notebookSync;const n=linked?window.PowerShare.changedDeviceCount(state.notebookSync,state.devices):0;el.hidden=!n;$('syncPromptText').textContent=n?`${n} device${n===1?'':'s'} changed, update Notebook?`:'';}
function runtimeLine(hours,assigned){if(!assigned)return 'Tick the machines this battery covers.';if(hours==null)return 'Those machines draw nothing, so there\'s no runtime to guess.';const rounded=number(hours,1);return `About ${rounded} hour${rounded==='1'?'':'s'} for the machines on this battery.`;}
function renderLabUps(){const box=$('labUpsList');if(!box)return;state.ups=state.ups||[];if(!state.ups.length){box.innerHTML='<p class="help empty-hint">No battery yet. Add one to see how long it might last.</p>';$('shutdownPlan').innerHTML='';return;}box.innerHTML=state.ups.map(u=>{const hosts=state.devices.filter(d=>u.hostIds.includes(d.linkId||d.id)||u.hostIds.includes(d.id));const load=hosts.reduce((a,d)=>a+M.watts(d),0);const hours=window.PowerShare.upsRuntimeHours(u.batteryWh,load);const checks=state.devices.map(d=>{const id=d.linkId||d.id;const on=u.hostIds.includes(id)||u.hostIds.includes(d.id);return `<label class="hit"><input type="checkbox" data-ups-host="${esc(u.id)}" data-host="${esc(d.id)}" ${on?'checked':''}> ${esc(d.name)}</label>`;}).join('');return `<article class="ups-block"><h3>${esc(u.name)}</h3><div class="rate-grid"><label>Name<input data-ups="${esc(u.id)}" data-ups-key="name" type="text" maxlength="100" value="${esc(u.name)}"></label><label>Model<input data-ups="${esc(u.id)}" data-ups-key="model" type="text" maxlength="80" value="${esc(u.model)}"></label><label>VA<input data-ups="${esc(u.id)}" data-ups-key="va" type="text" inputmode="decimal" value="${u.va}"></label><label>Watt rating<input data-ups="${esc(u.id)}" data-ups-key="watts" type="text" inputmode="decimal" value="${u.watts}"></label><label>Battery watt-hours<input data-ups="${esc(u.id)}" data-ups-key="batteryWh" type="text" inputmode="decimal" value="${u.batteryWh}"></label></div><p class="help">${esc(runtimeLine(hours,hosts.length>0))}</p><div class="ups-hosts">${checks||'<p class="help">Add a machine first.</p>'}</div><button type="button" class="quiet" data-ups-remove="${esc(u.id)}">Remove this battery</button></article>`;}).join('');
 const plan=state.ups.map(u=>{const lines=u.hostIds.map((id,i)=>{const d=state.devices.find(x=>(x.linkId||x.id)===id||x.id===id);if(!d)return '';const load=M.watts(d);const hours=window.PowerShare.upsRuntimeHours(u.batteryWh,load);return `<li>${i+1}. ${esc(d.name)} — ${hours==null?'no draw to time':`about ${esc(number(hours,1))} hours on its own`}</li>`;}).join('');return `<h3>${esc(u.name)}</h3><ol>${lines}</ol>`;}).join('');
 $('shutdownPlan').innerHTML=plan?`<p class="help">Shutdown order is the order you ticked. Each line is that machine alone on the battery.</p>${plan}<button type="button" id="printShutdown" class="secondary">Print the shutdown order</button>`:'';
}
$('addUps')?.addEventListener('click',()=>{state.ups=state.ups||[];if(state.ups.length>=20){toast('Twenty batteries is the cap.');return;}state.ups.push({id:uid(),name:'Battery',model:'',va:0,watts:0,batteryWh:0,hostIds:[]});renderLabUps();persist();});
$('labUpsList')?.addEventListener('input',e=>{const el=e.target,u=state.ups.find(x=>x.id===el.dataset.ups);if(!u)return;const key=el.dataset.upsKey;if(key==='name')u.name=el.value.slice(0,100);else if(key==='model')u.model=el.value.slice(0,80);else if(key==='va'||key==='watts'||key==='batteryWh')u[key]=num(el.value,0,100000,0);const hosts=state.devices.filter(d=>u.hostIds.includes(d.linkId||d.id)||u.hostIds.includes(d.id));const load=hosts.reduce((a,d)=>a+M.watts(d),0);const note=el.closest('.ups-block')?.querySelector('p.help');if(note)note.textContent=runtimeLine(window.PowerShare.upsRuntimeHours(u.batteryWh,load),hosts.length>0);persist();});
$('labUpsList')?.addEventListener('change',e=>{const el=e.target;if(el.dataset.upsHost){const u=state.ups.find(x=>x.id===el.dataset.upsHost);const d=state.devices.find(x=>x.id===el.dataset.host);if(!u||!d)return;const id=d.linkId||d.id;u.hostIds=u.hostIds.filter(x=>x!==id&&x!==d.id);if(el.checked)u.hostIds.push(id);renderLabUps();persist();return;}if(el.dataset.ups){const u=state.ups.find(x=>x.id===el.dataset.ups);if(u&&['va','watts','batteryWh'].includes(el.dataset.upsKey))el.value=u[el.dataset.upsKey];}});
$('labUpsList')?.addEventListener('click',e=>{const btn=e.target.closest('[data-ups-remove]');if(!btn)return;state.ups=state.ups.filter(u=>u.id!==btn.dataset.upsRemove);renderLabUps();persist();});
$('shutdownPlan')?.addEventListener('click',e=>{if(e.target.id!=='printShutdown')return;if(!proOn()){toast(proNote());return;}document.body.classList.add('print-shutdown');window.print();document.body.classList.remove('print-shutdown');});
// Region choices use only the checked local snapshot, never live network requests.
$('country').innerHTML+='<option value="US">United States</option>'+window.RegionRates.countries.filter(([id])=>id!=='US').map(([id,name])=>`<option value="${id}">${name}</option>`).join('');
$('usState').innerHTML=regions.filter(r=>r.country==='US').map(r=>`<option value="${r.id}">${r.name}</option>`).join('');
function renderRegion(){const r=regions.find(r=>r.id===state.region);$('country').value=r?.country||'';$('stateField').hidden=r?.country!=='US';$('usState').value=r?.country==='US'?r.id:'US';$('regionSource').innerHTML=r?`Published average: ${esc(r.currency)} ${r.rate} per kWh. <a href="${r.url}" target="_blank" rel="noopener noreferrer">${r.source}</a>, ${r.period}, published ${r.published}. ${r.note} Swap in the number from your own bill if this isn't it.`:'Pick a checked average, or type the rate from your bill. US numbers are EIA for August 2026, published 2026-10-23. Europe is Eurostat for January to June 2026, published 2026-10-30. An average is a starting point, not your tariff.';}
function applyRegion(id){const r=regions.find(r=>r.id===id);if(!r){state.region=null;renderRegion();persist();return;}const eu=!String(r.id).startsWith('US');state.region=r.id;state.rate=r.rate;state.currency=r.currency;state.tou=false;state.voltageMode=eu?'230':'120';state.voltage=eu?230:120;state.breaker=eu?16:15;renderInputs();persist();toast(`Loaded the ${r.name} average, and set ${eu?'230 V with a 16 A breaker':'120 V with a 15 A breaker'}. Use your own bill if it disagrees.`);}
$('voltagePreset').addEventListener('change',()=>{const mode=$('voltagePreset').value;if(mode==='120'){state.voltageMode='120';state.voltage=120;if(![15,20].includes(state.breaker))state.breaker=15;}else if(mode==='230'){state.voltageMode='230';state.voltage=230;if(![10,16].includes(state.breaker))state.breaker=16;}else state.voltageMode='custom';renderCircuit();persist();});
$('voltage').addEventListener('input',()=>{state.voltageMode='custom';state.voltage=num($('voltage').value,50,480,120);renderCircuit();persist();});
$('voltage').addEventListener('change',()=>{$('voltage').value=state.voltage;});
$('breakerPreset').addEventListener('change',()=>{const v=$('breakerPreset').value;if(v!=='custom')state.breaker=num(v,1,200,15);renderCircuit();persist();});
$('breaker').addEventListener('input',()=>{state.breaker=num($('breaker').value,1,200,15);renderCircuit();persist();});
$('breaker').addEventListener('change',()=>{$('breaker').value=state.breaker;});
$('country').addEventListener('change',()=>applyRegion($('country').value));
$('usState').addEventListener('change',()=>applyRegion($('usState').value));
const packDefinitions={pi:[['Raspberry Pi (estimate)',3,8],['Small NAS, 2 drives (estimate)',25,41]],cluster:[['Mini PC 1 (estimate)',8,35],['Mini PC 2 (estimate)',8,35],['Mini PC 3 (estimate)',8,35],['Network switch (estimate)',8,15]],rack:[['Old Dell rack server (estimate)',120,280],['Network switch (estimate)',8,15]],media:[['Media server, 8 drives (estimate)',55,89],['Network switch (estimate)',8,15]]};
$('starterPacks').addEventListener('click',e=>{const button=e.target.closest('[data-pack]');if(!button)return;const definitions=packDefinitions[button.dataset.pack];if(!definitions)return;const add=$('packMode').value==='add';if(add&&state.devices.length+definitions.length>100){toast('That pack would push you past 100 devices. Drop one, or replace the list.');return;}if(!add&&!confirm(`Replace your devices with ${button.textContent}? Rates and the other settings stay.`))return;const devices=definitions.map(([name,idle,load])=>({id:uid(),name,idle,load,loadPct:20,hours:24,start:0,selected:true}));state.devices=add?[...state.devices,...devices]:devices;renderDevices();renderResults();persist();toast(`${button.textContent} ${add?'added':'loaded'}. Treat the watts as a guess until you measure.`);});
$('exportCSV').addEventListener('click',async()=>{if(window.NativeExportCSV){try{await window.NativeExportCSV(window.PowerCSV.export(state));toast('CSV is ready to save or share.');}catch{toast('CSV share was cancelled.');}return;}const blob=new Blob([window.PowerCSV.export(state)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='homelab-power-costs.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('CSV downloaded. It has names, energy, costs, your rate, and the circuit settings.');});
window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#e=')){toast(window.PowerShare.encryptedLinkMessage());return;}if(!location.hash.startsWith('#s='))return;try{state=decode(location.hash);renderInputs();persist();toast('That shared setup is loaded.');}catch{toast('That share link didn\'t work. Kept what you already had.');}});
window.addEventListener('power:pro',()=>{renderTou();renderResults();});
function sameLink(existing,incoming){if(incoming.linkId&&(existing.linkId===incoming.linkId||existing.id===incoming.linkId))return true;const left=String(existing.name||'').trim().toLowerCase(),right=String(incoming.name||'').trim().toLowerCase();return !!right&&left===right&&String(existing.type||'')===String(incoming.type||'');}
function applyIncomingMeta(next){const payload=notebookPayload;if(!payload)return next;if(window.PowerShare.shouldApplyRate(state)&&payload.rate!=null)next.rate=payload.rate;if(proOn()&&payload.touEnabled===true){next.tou=true;if(payload.offRate!=null)next.offRate=payload.offRate;if(payload.peakRate!=null)next.peakRate=payload.peakRate;if(payload.peakStart!=null)next.peakStart=Math.min(23.99,payload.peakStart);if(payload.peakEnd!=null)next.peakEnd=Math.min(23.99,payload.peakEnd);}if(Array.isArray(payload.ups))next.ups=cleanStateUps(payload.ups.map(u=>({...u,hostIds:u.hostIds||[]})));if(next.devices.some(d=>d.linked))next.notebookSync=window.PowerShare.deviceFingerprint(next.devices);return next;}
function importedState(){const next=JSON.parse(JSON.stringify(state));next.devices=window.PowerShare.devicesFromInterop(notebookPayload);Object.assign(next,window.PowerShare.circuitFromInterop(notebookPayload));return applyIncomingMeta(next);}
function upgradeCopy(u){if(!u)return '';const months=window.PowerShare.upgradePayback(u);const who=u.name||'This machine';const back=months==null?'This never pays for itself.':`At ${money(u.price)}, the energy savings pay that back in ${window.PowerShare.paybackPhrase(months)}.`;return `Replacing ${who} would take it from ${number(u.currentW,1)} W to ${number(u.newW,1)} W. ${back} Your lab stays as it is until you apply this.`;}
function showUpgrade(u){const card=$('upgradeCard');if(!card)return;if(!u){card.hidden=true;return;}card.hidden=false;$('upgradeCopy').textContent=upgradeCopy(u);}
function maybeShowUpgrade(){const u=notebookPayload&&notebookPayload.upgrade;if(!u){showUpgrade(null);return;}const found=state.devices.some(d=>(d.linkId||d.id)===u.hostId||String(d.name||'').trim().toLowerCase()===String(u.name||'').trim().toLowerCase());showUpgrade(found?u:null);}
function applyUpgradeTo(target){const u=notebookPayload&&notebookPayload.upgrade;if(!u)return false;const device=(target.devices||[]).find(d=>(d.linkId||d.id)===u.hostId)||(target.devices||[]).find(d=>String(d.name||'').trim().toLowerCase()===String(u.name||'').trim().toLowerCase());if(!device)return false;device.idle=u.newW;device.load=u.newW;return true;}
function proNote(){const E=window.PowerEntitlement;return E&&E.usesStore&&E.usesStore()?'That\'s part of Pro. Get Pro is with your labs.':'That\'s part of Pro. Turn on the preview if you want to try it.';}
function paintNotebookSheet(){if(!notebookPayload)return;const devices=window.PowerShare.devicesFromInterop(notebookPayload);const skipped=(notebookPayload.devices||[]).filter(d=>(d.type==='vm'||d.type==='lxc')&&!(d.idleW>0)&&!(d.typicalW>0)).length;const title=notebookPayload.name||'Untitled lab';$('notebookImportTitle').textContent=title;$('notebookImportIntro').textContent=skipped?`${devices.length} device${devices.length===1?'':'s'} draw power. ${skipped} guest${skipped===1?'':'s'} with no wall draw ${skipped===1?'is':'are'} left out.`:`${devices.length} device${devices.length===1?'':'s'} in this lab.`;$('notebookImportList').innerHTML=devices.slice(0,8).map(d=>`<li>${esc(d.name)} · ${number(d.idle,1)} W idle, ${number(d.load,1)} W typical</li>`).join('')+(devices.length>8?`<li>${devices.length-8} more</li>`:'');const note=$('notebookUpgrade');if(notebookPayload.upgrade){note.hidden=false;note.textContent=upgradeCopy(notebookPayload.upgrade);maybeShowUpgrade();}else if(note){note.hidden=true;showUpgrade(null);}const access=window.PowerShare.interopAccess({pro:proOn(),profiles:window.PowerLabs?window.PowerLabs.profileCount():0});$('notebookLoad').classList.toggle('is-pro-locked',access.load==='pro');$('notebookMerge').classList.toggle('is-pro-locked',access.merge==='pro');$('notebookResync').classList.toggle('is-pro-locked',access.resync==='pro');if(!$('notebookImport').open)$('notebookImport').showModal();}
function closeNotebookHash(){notebookHold=false;try{history.replaceState(null,'',`${location.pathname}${location.search}`);}catch{}}
$('notebookView').addEventListener('click',()=>{notebookSnapshot=JSON.parse(JSON.stringify(state));notebookPreview=true;notebookHold=true;state=importedState();$('notebookBanner').hidden=false;$('notebookImport').close();renderInputs();maybeShowUpgrade();});
$('notebookBack').addEventListener('click',()=>{if(notebookSnapshot)state=notebookSnapshot;notebookSnapshot=null;notebookPreview=false;notebookHold=false;$('notebookBanner').hidden=true;renderInputs();persist();});
$('notebookLoad').addEventListener('click',()=>{const access=window.PowerShare.interopAccess({pro:proOn(),profiles:window.PowerLabs?window.PowerLabs.profileCount():0});if(access.load==='pro'){toast(proNote());return;}const next=importedState();const count=window.PowerLabs?window.PowerLabs.profileCount():0;notebookPreview=false;notebookSnapshot=null;$('notebookBanner').hidden=true;if(proOn()&&count>0){window.PowerLabs.addLab(notebookPayload.name||'Notebook lab',next);$('notebookImport').close();toast('Saved as a new lab.');return;}if(state.devices.length&&!confirm('Replace the lab on this device with this one?'))return;state=next;closeNotebookHash();$('notebookImport').close();renderInputs();persist();maybeShowUpgrade();toast('Loaded as your lab.');});
$('notebookMerge').addEventListener('click',()=>{if(!proOn()){toast(proNote());return;}const incoming=window.PowerShare.devicesFromInterop(notebookPayload);state.devices=[...state.devices];for(const device of incoming){if(state.devices.some(d=>sameLink(d,device)))continue;if(state.devices.length>=100)break;state.devices.push(device);}notebookPreview=false;$('notebookBanner').hidden=true;closeNotebookHash();$('notebookImport').close();renderInputs();persist();maybeShowUpgrade();toast('Added the devices that weren\'t already in this lab.');});
$('notebookResync').addEventListener('click',()=>{if(!proOn()){toast(proNote());return;}const incoming=window.PowerShare.devicesFromInterop(notebookPayload);for(const device of incoming){const found=state.devices.find(d=>sameLink(d,device));if(!found){if(state.devices.length<100)state.devices.push(device);continue;}found.idle=device.idle;found.load=device.load;if(device.partId)found.partId=device.partId;if(device.type)found.type=device.type;if(device.linkId)found.linkId=device.linkId;}notebookPreview=false;$('notebookBanner').hidden=true;closeNotebookHash();$('notebookImport').close();renderInputs();persist();maybeShowUpgrade();toast('Updated the devices that match this link.');});
$('notebookClose').addEventListener('click',()=>{notebookHold=false;$('notebookImport').close();persist();});
$('upgradeApply')?.addEventListener('click',()=>{if(!applyUpgradeTo(state)){toast('That machine isn\'t in this lab yet.');return;}$('upgradeCard').hidden=true;renderInputs();persist();toast('Applied the new watts. The rest of the lab is unchanged.');});
$('upgradeDismiss')?.addEventListener('click',()=>{$('upgradeCard').hidden=true;});
function rejectEncrypted(){if(!location.hash.startsWith('#e='))return false;toast(window.PowerShare.encryptedLinkMessage());return true;}
if(rejectEncrypted())notebookHold=false;
window.PowerApp={getStateOrigin:()=>stateOrigin,getState:()=>JSON.parse(JSON.stringify(state)),normalize,defaults,replaceState:raw=>{state=normalize(raw);notebookPreview=false;notebookHold=false;renderInputs();persist();},toast,openNotebookSheet:paintNotebookSheet};
if(notebookHold){window.PowerShare.decodeInterop(location.hash).then(payload=>{notebookPayload=payload;window.PowerApp.pendingNotebook=payload;if(window.PowerLabsReady)paintNotebookSheet();}).catch(err=>{notebookHold=false;toast(err.message||'That link didn\'t open.');persist();});}
renderInputs();persist();if(loadMessage)toast(loadMessage);
})();
