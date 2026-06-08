/* ============================================================
   game.js  ·  [GAME LAYER]
   Visual FX, shared question engine, all game modes, the
   progress dashboard, and boot/wiring. Depends on:
     vocabulary.js (data)  audio.js (sound)  progress.js (save/SRS)
   ============================================================ */

/* ---------- [FX] confetti + floating stars ---------- */
const FX = (() => {
  const cv = document.getElementById('fx'), c = cv.getContext('2d');
  let parts = [], running = false;
  function size(){ cv.width = innerWidth; cv.height = innerHeight; }
  addEventListener('resize', size); size();
  // rAF loop runs ONLY while particles exist (perf: self-stops when idle).
  function loop(){
    if (!parts.length){ running = false; c.clearRect(0,0,cv.width,cv.height); return; }
    running = true; c.clearRect(0,0,cv.width,cv.height);
    parts.forEach(p => {
      p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life--;
      c.save(); c.translate(p.x,p.y); c.rotate(p.rot);
      c.globalAlpha = Math.max(0, p.life/p.max); c.fillStyle = p.col;
      c.fillRect(-p.s/2,-p.s/2,p.s,p.s); c.restore();
    });
    parts = parts.filter(p => p.life>0 && p.y < cv.height+40);
    requestAnimationFrame(loop);
  }
  const COLORS = ["#F5A300","#E84A5F","#1FA39A","#7B3FC4","#4E9A2E","#E8527F"];
  return {
    confetti(n=120){
      for (let i=0;i<n;i++) parts.push({
        x: cv.width/2 + (Math.random()-.5)*120, y: cv.height*0.35,
        vx:(Math.random()-.5)*9, vy:-Math.random()*9-3,
        s:6+Math.random()*8, col:COLORS[i%COLORS.length],
        rot:Math.random()*6, vr:(Math.random()-.5)*.3, life:90+Math.random()*40, max:130
      });
      if (!running) loop();
    },
    star(x,y){
      const el = document.createElement('div');
      el.className = 'floatstar'; el.textContent = Math.random()<.5?'⭐':'✨';
      el.style.left = (x-16)+'px'; el.style.top = (y-16)+'px';
      document.body.appendChild(el); setTimeout(()=>el.remove(),1000);
    }
  };
})();

/* ---------- Image rendering with fallback ----------
   Loads a real image if the entry has one; on error swaps to
   emoji. Emoji-only entries render emoji directly (no network). */
function pic(lv, w, cls){
  const e = entryOf(lv, w);
  const emo = e.emoji || "🔡";
  if (e.image){
    return `<span class="${cls}"><img src="${e.image}" alt="${w}" loading="lazy"
      onerror="this.parentNode.innerHTML='${emo}'"></span>`;
  }
  return `<span class="${cls}" role="img" aria-label="${w}">${emo}</span>`;
}

/* ---------- Toast (achievements / unlocks) ---------- */
let toastTimer = null;
function toast(emoji, msg){
  const t = document.getElementById('toast');
  t.querySelector('.te').textContent = emoji;
  document.getElementById('toastMsg').textContent = msg;
  t.classList.add('show'); clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> t.classList.remove('show'), 2600);
}

/* ---------- HUD chips + level locks ---------- */
function refreshChips(){
  document.getElementById('streakChip').textContent = DB.streak;
  document.getElementById('starChip').textContent  = DB.stars;
  document.getElementById('badgeChip').textContent = Object.keys(DB.badges).length;
}
function refreshLocks(){
  document.querySelectorAll('.pill').forEach(p=>{
    const lv = p.dataset.lv;
    const locked = !DB.unlocked[lv];
    p.classList.toggle('locked', locked);
    const lk = p.querySelector('.lock'); if (lk) lk.style.display = locked ? 'inline' : 'none';
  });
}

/* ---------- [ENGINE] shared state ---------- */
const $ = s => document.querySelector(s);
const shuffle = a => a.map(x=>[Math.random(),x]).sort((p,q)=>p[0]-q[0]).map(p=>p[1]);
let LV = "K1", MODE = "", score = 0, qi = 0, queue = [], total = 0, reviewMode = false;

function showScreen(){ $('#home').style.display='none'; $('#dash').classList.remove('show'); $('#screen').classList.add('show'); }
function goHome(){ if (window.speechSynthesis) speechSynthesis.cancel();
  $('#screen').classList.remove('show'); $('#dash').classList.remove('show');
  $('#home').style.display='block'; refreshChips(); refreshLocks(); }
function setScore(){ $('#score').textContent = '⭐ ' + score; }
function setProg(p){ $('#progbar').style.width = p + '%'; }

function afterRound(){ // shared post-round bookkeeping
  Gamify.checkUnlocks(lv => toast("🔓", lv + " unlocked!"));
  Gamify.checkAchievements(a => toast(a.e, "Badge: " + a.n));
  refreshChips(); refreshLocks();
}

/* ============================================================
   MODE 1 · QUIZ (adaptive choices + SRS) — also powers REVIEW
   ============================================================ */
function startQuiz(useReview){
  reviewMode = !!useReview; MODE = useReview ? "review" : "quiz";
  score = 0; qi = 0;
  const pool = useReview ? SRS.wrongList(LV) : SRS.pickWeighted(LV, 10);
  if (useReview && pool.length === 0){
    showScreen();
    $('#play').innerHTML =
      `<div class="done"><div class="trophy">🎉</div><h2>Nothing to review!</h2>
       <p class="res">No wrong words in ${LV}. Great memory!</p>
       <button class="btn alt" onclick="goHome()">🏠 Home</button></div>`;
    setProg(100); return;
  }
  queue = shuffle(pool).slice(0,10); total = queue.length;
  showScreen(); setScore(); nextQuiz();
}
function nextQuiz(){
  if (qi >= total) return finishRound();
  setProg(qi/total*100);
  const word = queue[qi];
  const n = CHOICES[LV] || 4;
  const wrongs = shuffle(wordsOf(LV).filter(w=>w!==word)).slice(0, n-1);
  const choices = shuffle([word, ...wrongs]);
  $('#play').innerHTML = `
    <div class="prompt">
      <button class="speak" id="sp" aria-label="Play word sound">🔊</button>
      <p class="hint">Listen, then tap the right picture${reviewMode?' · Review round':''}</p>
    </div>
    <div class="opts n${n}" id="opts" role="group" aria-label="Answer choices">
      ${choices.map(c=>`<button class="opt" data-w="${c}" tabindex="0" aria-label="${c}">${pic(LV,c,'oimg')}</button>`).join('')}
    </div>
    <div class="fb" id="fb" aria-live="assertive"></div>`;
  $('#sp').onclick = () => Audio2.speak(word);
  setTimeout(()=>Audio2.speak(word),350);
  bindOptions(word, nextQuiz);
}

/* Shared option handler (mouse + keyboard). [A11Y] */
function bindOptions(word, advance){
  const opts = [...document.querySelectorAll('.opt')];
  opts.forEach((o,idx)=>{
    o.onclick = () => choose(o, word, advance);
    o.onkeydown = e => {
      if (e.key==='Enter'||e.key===' '){ e.preventDefault(); o.click(); }
      if (e.key==='ArrowRight'){ (opts[idx+1]||opts[0]).focus(); }
      if (e.key==='ArrowLeft'){ (opts[idx-1]||opts[opts.length-1]).focus(); }
    };
  });
  opts[0] && opts[0].focus();
}
function choose(el, word, advance){
  document.querySelectorAll('.opt').forEach(o=> o.style.pointerEvents='none');
  const ok = el.dataset.w === word;
  SRS.record(LV, word, ok);
  if (ok){
    el.classList.add('right'); score++; setScore();
    Audio2.good(); Audio2.speak(word);
    $('#fb').textContent = '🎉 ' + praise(); $('#fb').style.color = 'var(--grass)';
    const r = el.getBoundingClientRect();
    for (let i=0;i<5;i++) setTimeout(()=>FX.star(r.left+r.width/2+(Math.random()-.5)*60, r.top+30), i*70);
  } else {
    el.classList.add('wrong'); Audio2.bad();
    document.querySelectorAll('.opt').forEach(o=>{ if (o.dataset.w===word) o.classList.add('right'); });
    $('#fb').textContent = '💪 Keep trying'; $('#fb').style.color = 'var(--coral)';
  }
  qi++; setTimeout(advance, 1250);
}

/* ============================================================
   MODE 2 · FLASHCARD — flip, hear, self-paced
   ============================================================ */
function startFlash(){
  MODE = "flashcard"; queue = shuffle(SRS.pickWeighted(LV, wordsOf(LV).length)); qi = 0;
  showScreen(); renderFlash();
}
function renderFlash(){
  setProg((qi+1)/queue.length*100);
  const w = queue[qi];
  $('#score').textContent = '🃏 ' + (qi+1) + '/' + queue.length;
  $('#play').innerHTML = `
    <div class="flash"><div class="flashinner" id="fi" tabindex="0" role="button" aria-label="Flashcard, tap to flip">
      <div class="fface">${pic(LV,w,'wordimg')}<p class="hint">Tap to see the word</p></div>
      <div class="fface fback"><span class="bigword">${w}</span>
        <button class="speak" id="fsp" aria-label="Play sound">🔊</button></div>
    </div></div>
    <div class="flashnav">
      <button class="btn alt" id="fprev">⬅️ Back</button>
      <span class="score">${qi+1}/${queue.length}</span>
      <button class="btn" id="fnext">Next ➡️</button>
    </div>`;
  const fi = $('#fi');
  fi.onclick = () => { fi.classList.toggle('flip'); if (fi.classList.contains('flip')) Audio2.speak(w); };
  fi.onkeydown = e => { if (e.key==='Enter'||e.key===' '){ e.preventDefault(); fi.click(); } };
  $('#fsp').onclick = e => { e.stopPropagation(); Audio2.speak(w); };
  $('#fprev').onclick = () => { if (qi>0){ qi--; renderFlash(); } };
  $('#fnext').onclick = () => { if (qi<queue.length-1){ qi++; renderFlash(); } else finishRound(true); };
  setTimeout(()=>Audio2.speak(w),300);
}

/* ============================================================
   MODE 3 · ADVENTURE — sequential stages on a map
   ============================================================ */
let advStage = 0; const advTotal = 4;
function startAdventure(){ MODE = "adventure"; advStage = 0; renderAdvMap(); }
function renderAdvMap(){
  showScreen(); setProg(advStage/advTotal*100);
  $('#score').textContent = '🗺️ Stage ' + (advStage+1) + '/' + advTotal;
  let nodes = '';
  for (let i=0;i<advTotal;i++){
    const cls = i<advStage?'done':i===advStage?'cur':'lock';
    const ic  = i<advStage?'✅':i===advStage?'▶️':'🔒';
    nodes += `<button class="advnode ${cls}" data-i="${i}" ${i>advStage?'disabled':''}>
      <span class="num">${i+1}</span><span style="flex:1;text-align:left;font-weight:600">Stage ${i+1}</span>
      <span style="font-size:1.4rem">${ic}</span></button>`;
  }
  $('#play').innerHTML = `<p class="hint" style="text-align:center;margin-bottom:8px">Clear each stage to move ahead!</p>
    <div class="advmap">${nodes}</div>`;
  document.querySelectorAll('.advnode').forEach(nd=>{
    if (nd.classList.contains('lock')) return;
    nd.onclick = () => playAdvStage();
  });
}
function playAdvStage(){ score = 0; qi = 0; total = advTotal; queue = shuffle(SRS.pickWeighted(LV, advTotal)); nextAdv(); }
function nextAdv(){
  if (qi >= total){
    const passed = score >= Math.ceil(total*0.5);
    if (passed){ advStage++; FX.confetti(60); }
    if (advStage >= advTotal){ return finishRound(); }
    setTimeout(renderAdvMap, 600); return;
  }
  setProg(qi/total*100);
  const word = queue[qi]; const n = CHOICES[LV] || 4;
  const wrongs = shuffle(wordsOf(LV).filter(w=>w!==word)).slice(0, n-1);
  const choices = shuffle([word, ...wrongs]);
  $('#play').innerHTML = `
    <div class="prompt"><button class="speak" id="sp" aria-label="Play sound">🔊</button>
      <p class="hint">Stage ${advStage+1} · question ${qi+1}/${total}</p></div>
    <div class="opts n${n}" role="group">${choices.map(c=>
      `<button class="opt" data-w="${c}" tabindex="0" aria-label="${c}">${pic(LV,c,'oimg')}</button>`).join('')}</div>
    <div class="fb" id="fb" aria-live="assertive"></div>`;
  $('#sp').onclick = () => Audio2.speak(word); setTimeout(()=>Audio2.speak(word),300);
  bindOptions(word, nextAdv);
}

/* ============================================================
   MODE 4 · MEMORY MATCH — pair word card with picture card
   ============================================================ */
let memFlipped = [], memLock = false, memPairs = 0;
function startMemory(){
  MODE = "memory"; memFlipped = []; memLock = false;
  const pool = shuffle(SRS.pickWeighted(LV, 6)); memPairs = pool.length;
  let deck = [];
  pool.forEach(w => { deck.push({w,type:'word'}); deck.push({w,type:'pic'}); });
  deck = shuffle(deck);
  showScreen(); setProg(0); $('#score').textContent = '🧠 0/' + memPairs;
  const cols = 4;
  $('#play').innerHTML = `<p class="hint" style="text-align:center;margin-bottom:8px">Match each word with its picture!</p>
    <div class="memgrid" id="memgrid" style="grid-template-columns:repeat(${cols},1fr)"></div>`;
  const g = $('#memgrid');
  deck.forEach((card,i)=>{
    const face = card.type==='word'
      ? `<div class="memface memback"><span>${card.w}</span></div>`
      : `<div class="memface memback">${pic(LV,card.w,'oimg')}</div>`;
    const el = document.createElement('div');
    el.className = 'memcard'; el.dataset.w = card.w; el.dataset.i = i; el.tabIndex = 0;
    el.setAttribute('role','button'); el.setAttribute('aria-label','Memory card');
    el.innerHTML = `<div class="memface memfront">?</div>${face}`;
    el.onclick = () => memTap(el);
    el.onkeydown = e => { if (e.key==='Enter'||e.key===' '){ e.preventDefault(); memTap(el); } };
    g.appendChild(el);
  });
}
function memTap(el){
  if (memLock || el.classList.contains('flip') || el.classList.contains('done')) return;
  el.classList.add('flip');
  if (el.querySelector('.memback span')) Audio2.speak(el.dataset.w);
  memFlipped.push(el);
  if (memFlipped.length === 2){
    memLock = true;
    const [a,b] = memFlipped;
    if (a.dataset.w === b.dataset.w && a.dataset.i !== b.dataset.i){
      setTimeout(()=>{
        a.classList.add('done'); b.classList.add('done'); Audio2.good();
        const r = a.getBoundingClientRect(); FX.star(r.left+r.width/2, r.top);
        memFlipped = []; memLock = false;
        const done = document.querySelectorAll('.memcard.done').length/2;
        $('#score').textContent = '🧠 ' + done + '/' + memPairs; setProg(done/memPairs*100);
        if (done >= memPairs){ score = memPairs; total = memPairs; setTimeout(()=>finishRound(),500); }
      },420);
    } else {
      Audio2.bad();
      setTimeout(()=>{ a.classList.remove('flip'); b.classList.remove('flip'); memFlipped=[]; memLock=false; },800);
    }
  }
}

/* ============================================================
   Completion — stars, confetti, history, unlocks/achievements
   ============================================================ */
function finishRound(silent){
  setProg(100);
  if (silent){ // flashcards: friendly end card, no scoring
    Gamify.recordRound(MODE, LV, 0, 0); afterRound();
    $('#play').innerHTML = `<div class="done"><div class="trophy">🃏</div>
      <h2>All done!</h2><p class="res">You reviewed every card.</p>
      <button class="btn" onclick="startFlash()">🔁 Again</button>
      <button class="btn alt" onclick="goHome()">🏠 Home</button></div>`;
    return;
  }
  const max = (MODE === 'memory') ? memPairs : total;
  const pct = max ? score/max : 0;
  const starsEarned = pct>=.8 ? 3 : pct>=.5 ? 2 : 1;
  Gamify.addStars(starsEarned + score);
  Gamify.recordRound(MODE, LV, score, max);
  afterRound();
  if (pct >= .5){ FX.confetti(140); }
  Audio2.win();
  const msg = pct>=.8 ? 'Amazing!' : pct>=.5 ? 'Good job!' : 'Keep practising!';
  const stars = '⭐'.repeat(starsEarned) + '☆'.repeat(3-starsEarned);
  $('#play').innerHTML = `<div class="done">
    <div class="trophy">🏆</div><h2>${msg}</h2>
    <div class="starline">${[...stars].map((s,i)=>`<span style="animation-delay:${i*.15}s">${s}</span>`).join('')}</div>
    <div class="res">Score: ${score} / ${max} · +${starsEarned+score} ⭐</div>
    <button class="btn" id="again">🔁 Play Again</button>
    <button class="btn alt" onclick="goHome()">🏠 Home</button></div>`;
  $('#again').onclick = () => routeGame(MODE);
}

/* ============================================================
   [DASH] progress dashboard
   ============================================================ */
function openDash(){
  $('#home').style.display='none'; $('#screen').classList.remove('show');
  $('#dash').classList.add('show'); renderDash();
}
function renderDash(){
  const totSeen = Object.values(DB.mastery).reduce((a,m)=>a+m.seen,0);
  const totCorrect = Object.values(DB.mastery).reduce((a,m)=>a+m.correct,0);
  const mastered = Object.values(DB.mastery).filter(m=>m.seen>=3 && m.correct/m.seen>=.9).length;
  const acc = totSeen ? Math.round(totCorrect/totSeen*100) : 0;
  $('#dashStats').innerHTML =
    stat(DB.stars,'Total Stars') + stat(DB.streak+'🔥','Day Streak') +
    stat(acc+'%','Accuracy') + stat(mastered,'Words Mastered') +
    stat(DB.history.length,'Rounds Played') +
    stat(Object.keys(DB.badges).length+'/'+ACHIEVEMENTS.length,'Badges');
  $('#dashBadges').innerHTML = ACHIEVEMENTS.map(a=>
    `<div class="badge ${DB.badges[a.id]?'earned':''}"><div class="be">${a.e}</div><div class="bn">${a.n}</div></div>`).join('');
  $('#curLvLabel').textContent = LV;
  $('#dashMastery').innerHTML = wordsOf(LV).map(w=>{
    const p = Math.round(SRS.pct(LV,w)*100);
    return `<div class="mrow"><span class="w">${emojiOf(LV,w)} ${w}</span>
      <span class="mbar"><div style="width:${p}%"></div></span><span class="mpct">${p}%</span></div>`;
  }).join('') || '<p class="hint">Play this level to see word mastery.</p>';
}
function stat(v,l){ return `<div class="stat"><div class="v">${v}</div><div class="l">${l}</div></div>`; }

/* ============================================================
   [BOOT] level pills, routing, wiring, async init
   ============================================================ */
function buildLevelPills(){
  const box = $('#levels');
  box.innerHTML = LEVELS.map((lv,i)=>{
    const on = i===0 ? 'on' : '';
    const sel = i===0 ? 'true' : 'false';
    return `<button class="pill ${on}" data-lv="${lv}" role="tab" aria-selected="${sel}">
      ${lv} <span class="lock">🔒</span></button>`;
  }).join('');
  box.querySelectorAll('.pill').forEach(b=> b.onclick = () => pickLevel(b));
}
function pickLevel(b){
  const lv = b.dataset.lv;
  if (!DB.unlocked[lv]){ toast("🔒", lv + " is locked. Reach 60% mastery on the level before it."); return; }
  document.querySelectorAll('.pill').forEach(p=>{ p.classList.remove('on'); p.setAttribute('aria-selected','false'); });
  b.classList.add('on'); b.setAttribute('aria-selected','true'); LV = lv;
}
function routeGame(g){
  if (!DB.unlocked[LV]){ toast("🔒","Finish earlier level to unlock "+LV); return; }
  if (!hasLevelWords(LV)){ toast("📭","No words for "+LV+" this month."); return; }
  ({ quiz:()=>startQuiz(false), review:()=>startQuiz(true), flashcard:startFlash,
     adventure:startAdventure, memory:startMemory }[g] || (()=>{}))();
}

async function boot(){
  try { await loadVocabulary(); }
  catch(e){
    document.getElementById('play') &&
      (document.getElementById('home').innerHTML =
        `<div class="done"><div class="trophy">⚠️</div><h2>Could not load words</h2>
         <p class="res">${e.message}</p>
         <p class="hint">Tip: this game must be served over http(s). Use GitHub Pages,
         Netlify, or run a local server (e.g. <code>python -m http.server</code>) —
         opening the file directly can block loading data/vocabulary.json.</p></div>`);
    return;
  }
  buildLevelPills();
  document.querySelectorAll('.card').forEach(c=> c.onclick = () => routeGame(c.dataset.game));
  $('#back').onclick = goHome; $('#navHome').onclick = goHome;
  $('#navDash').onclick = openDash; $('#dashBack').onclick = goHome;
  $('#resetBtn').onclick = () => {
    if (confirm('Erase all stars, badges and progress?')){
      DB = Store.reset(); refreshChips(); refreshLocks(); renderDash(); toast("🗑️","Progress reset");
    }
  };
  Gamify.touchStreak();
  Gamify.checkAchievements(a=>{});
  refreshChips(); refreshLocks();
}
document.addEventListener('DOMContentLoaded', boot);
