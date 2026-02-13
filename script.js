
// ====== Globals ======
let N_PLAYERS = 7;
const TBODY = document.getElementById('tbody');
const TFOOT = document.getElementById('tfoot');
const THEAD = document.getElementById('thead');
const CONTRIB_DEFAULT = 10; // £10 each by default
const AUTOSAVE_KEY = 'bisc_autosave_v9';
let blockDirty = false;           // prevents repeated totals rows
let lastTotalsSignature = '';     // extra guard vs accidental repeat

// ====== Time ======
function tick(){ document.getElementById('datetime').innerText = new Date().toLocaleString(); }
setInterval(tick, 1000); tick();

// ====== Build header/footer ======
function buildHeader(){
  let h = '<tr><th>Round#</th>';
  for(let i=1;i<=N_PLAYERS;i++){
    const saved = localStorage.getItem(`bisc_p${i}`) || `Player ${i}`;
    h += `<th id="p${i}" contenteditable="true" oninput="onNameEdit(${i})">${saved}</th>`;
  }
  h += '<th>Total</th></tr>'; // Rightmost "Total" -> Contribution sum only
  THEAD.innerHTML = h;
}

function buildFooter(){
  let rem = '<tr><td>Remaining Drops (24)</td>';
  for(let i=1;i<=N_PLAYERS;i++) rem += `<td id="rem_${i}">0</td>`;
  rem += '<td class="right-total"></td></tr>';

  let save = '<tr><td>Pts to Save for Drop (24)</td>';
  for(let i=1;i<=N_PLAYERS;i++) save += `<td id="save_${i}">0</td>`;
  save += '<td class="right-total"></td></tr>';

  let contrib = '<tr><td>Contribution (£)</td>';
  for(let i=1;i<=N_PLAYERS;i++) contrib += `<td><input type="number" min="0" step="1" value="${CONTRIB_DEFAULT}" class="footer-input" id="contrib_${i}" oninput="recalcContrib();autoSave()"/></td>`;
  contrib += `<td id="contribTotal" class="right-total">£${(N_PLAYERS*CONTRIB_DEFAULT).toFixed(2)}</td></tr>`;

  TFOOT.innerHTML = rem + save + contrib;
}

// ====== Rounds ======
function addEmptyRound(){
  const idx = TBODY.querySelectorAll('tr[data-type="round"]').length + 1;
  const tr = document.createElement('tr'); tr.dataset.type='round';
  let html = `<td>${idx}</td>`;
  for(let i=0;i<N_PLAYERS;i++) html += `<td contenteditable="true" inputmode="numeric" oninput="onEditCell(this)"></td>`;
  html += '<td></td>'; // rightmost blank
  tr.innerHTML = html; TBODY.appendChild(tr);
}

function onEditCell(){ blockDirty = true; recalc(); autoSave(); }

// ====== Helpers ======
function rows(){ return Array.from(TBODY.children); }
function lastTotalsIndex(){ const r=rows(); for(let i=r.length-1;i>=0;i--) if(r[i].dataset.type==='total') return i; return -1; }
function currentSegmentRows(){ const idx=lastTotalsIndex(); return rows().slice(idx+1).filter(r=>r.dataset.type==='round'); }
function parseIntSafe(v){ const n=parseInt(String(v||'').replace(/[^0-9-]/g,''),10); return isNaN(n)?0:n; }
function valOrZero(text){ return parseIntSafe(text); }

function computeSegmentSignature(){
  const seg = currentSegmentRows();
  return seg.map(tr=>Array.from(tr.querySelectorAll('td[contenteditable]')).map(td=>td.innerText.trim()).join('|')).join('||');
}

// cumulative totals including all rounds so far; resets when a totals row had blank for that player
function cumulativeTotalsNow(){
  const sums = Array(N_PLAYERS).fill(0);
  rows().forEach(tr=>{
    if(tr.dataset.type==='round'){
      tr.querySelectorAll('td[contenteditable]').forEach((c,i)=> sums[i]+=valOrZero(c.innerText));
    } else if(tr.dataset.type==='total'){
      const tds = Array.from(tr.querySelectorAll('td')).slice(1,1+N_PLAYERS);
      tds.forEach((td,i)=>{ if(td.innerText.trim()==='') sums[i]=0; }); // OUT reset
    }
  });
  return sums;
}

// cumulative totals only up to the last totals row (baseline at block start)
function cumulativeBeforeCurrentBlock(){
  const idx = lastTotalsIndex();
  const sums = Array(N_PLAYERS).fill(0);
  rows().slice(0, idx+1).forEach(tr=>{
    if(tr.dataset.type==='round'){
      tr.querySelectorAll('td[contenteditable]').forEach((c,i)=> sums[i]+=valOrZero(c.innerText));
    } else if(tr.dataset.type==='total'){
      const tds = Array.from(tr.querySelectorAll('td')).slice(1,1+N_PLAYERS);
      tds.forEach((td,i)=>{ if(td.innerText.trim()==='') sums[i]=0; });
    }
  });
  return sums;
}

// ====== Recalc visuals & footer ======
function recalc(){
  // Clear OUT styles
  currentSegmentRows().forEach(tr=> tr.querySelectorAll('td[contenteditable]').forEach(td=> td.classList.remove('out')));
  for(let i=1;i<=N_PLAYERS;i++){ const th=document.getElementById(`p${i}`); if(th) th.classList.remove('out-header'); }

  const baseline = cumulativeBeforeCurrentBlock();
  const segTotals = Array(N_PLAYERS).fill(0);
  currentSegmentRows().forEach(tr=>{
    tr.querySelectorAll('td[contenteditable]').forEach((td,i)=> segTotals[i]+=valOrZero(td.innerText));
  });

  // OUT if baseline + segTotals > 200
  for(let i=0;i<N_PLAYERS;i++){
    const out = baseline[i] + segTotals[i] > 200;
    if(out){
      currentSegmentRows().forEach(tr=>{ const cell=tr.querySelectorAll('td[contenteditable]')[i]; if(cell) cell.classList.add('out'); });
      const th=document.getElementById(`p${i+1}`); if(th) th.classList.add('out-header');
    }
  }

  // FOOTER (Remaining Drops & Pts to Save) must use ACCUMULATED totals
  const cum = cumulativeTotalsNow();
  for(let i=1;i<=N_PLAYERS;i++){
    const total = cum[i-1];
    const rem = Math.max(0, Math.floor((200 - total)/24));
    const save = Math.max(0, 200 - (rem*24 + total));
    const remCell=document.getElementById(`rem_${i}`), saveCell=document.getElementById(`save_${i}`);
    if(remCell) remCell.innerText = rem;
    if(saveCell) saveCell.innerText = save;
  }
}

// ====== Totals row (cumulative values; one per block; none for empty/unchanged) ======
function segmentHasAnyScore(){
  return currentSegmentRows().some(tr => Array.from(tr.querySelectorAll('td[contenteditable]')).some(td => td.innerText.trim()!==''));
}

function addTotalsRow(){
  const r = rows();
  if(r.length && r[r.length-1].dataset.type==='total'){
    addEmptyRound(); recalc(); autoSave(); return; // never duplicate
  }
  if(!segmentHasAnyScore() || !blockDirty){
    if(currentSegmentRows().length===0) addEmptyRound();
    recalc(); autoSave(); return;
  }

  // prevent accidental repeat by comparing segment signature
  const sig = computeSegmentSignature();
  if(sig && sig === lastTotalsSignature){ addEmptyRound(); recalc(); autoSave(); return; }

  const baseline = cumulativeBeforeCurrentBlock();
  const segTotals = Array(N_PLAYERS).fill(0);
  currentSegmentRows().forEach(tr=> tr.querySelectorAll('td[contenteditable]').forEach((td,i)=> segTotals[i]+=valOrZero(td.innerText)));

  const cum = cumulativeTotalsNow(); // totals up to now (before appending)

  const tr = document.createElement('tr'); tr.dataset.type='total'; tr.className='total-row';
  let html = '<td>Total</td>';
  for(let i=0;i<N_PLAYERS;i++){
    const out = baseline[i] + segTotals[i] > 200;  // OUT for this block if crossing 200
    html += out ? '<td></td>' : `<td>${cum[i]}</td>`;
  }
  html += '<td></td>'; tr.innerHTML = html; TBODY.appendChild(tr);

  // Start next block
  lastTotalsSignature = sig; // remember the block signature that produced this totals row
  addEmptyRound();
  blockDirty = false;
  recalc(); autoSave();
}

// ====== Contributions ======
function recalcContrib(){
  let sum=0; for(let i=1;i<=N_PLAYERS;i++){ sum+=Number(document.getElementById(`contrib_${i}`).value||0); }
  const el=document.getElementById('contribTotal'); if(el) el.innerText=`£${sum.toFixed(2)}`;
}

// ====== Names ======
function onNameEdit(i){ const el=document.getElementById(`p${i}`); if(!el) return; localStorage.setItem(`bisc_p${i}`, el.innerText.trim()); autoSave(); }
function clearNames(){ for(let i=1;i<=N_PLAYERS;i++){ localStorage.removeItem(`bisc_p${i}`); const el=document.getElementById(`p${i}`); if(el) el.innerText=`Player ${i}`; } autoSave(); }

// ====== Player count (2–7) ======
function setPlayerCount(n){
  n=Math.max(2,Math.min(7,n)); if(n===N_PLAYERS) return; N_PLAYERS=n; document.getElementById('playerCount').value=String(n);
  buildHeader(); buildFooter();
  Array.from(TBODY.children).forEach(tr=>{
    const isRound=(tr.dataset.type!=='total');
    const tds=tr.querySelectorAll('td');
    const rightCell=tds[tds.length-1];
    const cells=Array.from(tr.querySelectorAll(isRound?'td[contenteditable]':'td:not(:first-child):not(:last-child)'));
    const oldVals=cells.map(td=>td.innerText);
    cells.forEach(td=>td.remove());
    for(let i=0;i<N_PLAYERS;i++){
      const td=document.createElement('td');
      if(isRound){ td.setAttribute('contenteditable','true'); td.setAttribute('inputmode','numeric'); td.oninput=onEditCell; td.innerText=(oldVals[i]!==undefined)?oldVals[i]:''; }
      else{ td.innerText=(oldVals[i]!==undefined)?oldVals[i]:''; }
      rightCell.before(td);
    }
  });
  recalcContrib(); recalc(); autoSave();
}

// ====== Snapshot + Autosave ======
function rowsToData(){
  return rows().map(tr=>{
    const type=tr.dataset.type||'round';
    if(type==='total'){
      const vals=Array.from(tr.querySelectorAll('td')).slice(1,1+N_PLAYERS).map(td=>td.innerText);
      return {type:'total', values:vals};
    } else {
      const cells=Array.from(tr.querySelectorAll('td[contenteditable]')).map(td=>td.innerText);
      return {type:'round', cells};
    }
  });
}
function serialize(){
  return { playerCount:N_PLAYERS, names:Array.from({length:N_PLAYERS},(_,i)=>document.getElementById(`p${i+1}`).innerText.trim()), rows:rowsToData(), contrib:Array.from({length:N_PLAYERS},(_,i)=>Number(document.getElementById(`contrib_${i+1}`).value||0)), lastSig:lastTotalsSignature };
}
function deserialize(data){
  N_PLAYERS=Math.max(2,Math.min(7,data.playerCount||7)); document.getElementById('playerCount').value=String(N_PLAYERS);
  buildHeader(); buildFooter(); TBODY.innerHTML='';
  (data.rows||[]).forEach(r=>{
    if(r.type==='total'){
      const tr=document.createElement('tr'); tr.dataset.type='total'; tr.className='total-row'; let html='<td>Total</td>';
      for(let i=0;i<N_PLAYERS;i++){ const v=(r.values&&r.values[i]!==undefined)?r.values[i]:''; html+=`<td>${v}</td>`; }
      html+='<td></td>'; tr.innerHTML=html; TBODY.appendChild(tr);
    } else {
      const tr=document.createElement('tr'); tr.dataset.type='round'; let html=`<td>${TBODY.querySelectorAll('tr[data-type="round"]').length+1}</td>`;
      for(let i=0;i<N_PLAYERS;i++){ const v=(r.cells&&r.cells[i]!==undefined)?r.cells[i]:''; html+=`<td contenteditable="true" inputmode="numeric" oninput="onEditCell(this)">${v}</td>`; }
      html+='<td></td>'; tr.innerHTML=html; TBODY.appendChild(tr);
    }
  });
  (data.contrib||[]).forEach((v,i)=>{ const el=document.getElementById(`contrib_${i+1}`); if(el) el.value=v; });
  lastTotalsSignature = data.lastSig || ''; blockDirty=false; recalcContrib(); recalc();
}

function autoSave(){ localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(serialize())); }
function saveSnapshot(){ autoSave(); alert('Snapshot saved locally.'); }
function restoreSnapshot(){ const raw=localStorage.getItem(AUTOSAVE_KEY); if(!raw){ alert('No snapshot found.'); return; } try{ deserialize(JSON.parse(raw)); }catch(e){ alert('Failed to restore snapshot.'); } }

function newGame(){ TBODY.innerHTML=''; addEmptyRound(); blockDirty=false; lastTotalsSignature=''; for(let i=1;i<=N_PLAYERS;i++){ const el=document.getElementById(`contrib_${i}`); if(el) el.value=CONTRIB_DEFAULT; } recalcContrib(); recalc(); autoSave(); }

// ====== Print / PDF ======
function exportPDF(){ window.print(); }
function share(){ alert('Share coming soon.'); }

// ====== Boot ======
(function boot(){ const raw=localStorage.getItem(AUTOSAVE_KEY); if(raw){ try{ deserialize(JSON.parse(raw)); return; }catch(e){} } buildHeader(); buildFooter(); addEmptyRound(); recalc(); recalcContrib(); })();
