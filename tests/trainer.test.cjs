// Run with node --test tests/trainer.test.cjs. No packages or network required.
// The harness runs the real inline app in an isolated VM with a controlled clock.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const [page, source] = html.split('<script>');
const program = new vm.Script(source.split('</script>')[0], { filename: 'trainer-inline.js' });

function element() {
  return {
    children: [], dataset: {}, value: '', textContent: '', style: {},
    classList: { toggle() {} },
    after(child) { child.previousElementSibling = this; },
    showModal(){this.open=true}, close(){this.open=false}, focus() {}, addEventListener() {},
    append(...items) { this.children.push(...items); },
    prepend(item) { this.children.unshift(item); },
    replaceWith(item) { this.replacement = item; },
    replaceChildren(...items) { this.children = items; },
    add(item) { this.children.push(item); },
    getAttribute(key) { return this[key]; },
    setAttribute(key, value) { this[key] = value; }
  };
}

function boot(saved = {}, storageFull = false, language = 'it-IT', firstVisit = false) {
  if (!firstVisit) saved['trainer-terms-version']='1';
  const elements = new Map();
  for (const [tag, id] of page.matchAll(/<[^<>]+\bid="([^"]+)"[^<>]*>/g)) {
    assert(!elements.has(id), 'Duplicate ID ' + id);
    elements.set(id, { ...element(), hidden: /\shidden\b/.test(tag) });
  }
  for (const [, id, options] of page.matchAll(/<select[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    elements.get(id).options = [...options.matchAll(/<option value="([^"]+)">([^<]+)</g)]
      .map(([,value,textContent]) => ({ value, textContent }));
  }
  const main = element();
  const context = vm.createContext({
    assert, navigator: {language}, setInterval() {}, clearInterval() {}, confirm: () => false, alert() {},
    window: { scrollTo() {} },
    localStorage: {
      getItem: key => saved[key] ?? null,
      setItem(key, value) {
        if (storageFull) throw new Error('Storage full');
        saved[key] = value;
      }
    },
    Option: function(text, value) { this.textContent = text; this.value = value; },
    document: {
      getElementById: id => elements.get(id),
      createElement: element, createTextNode: element,
      querySelector: () => main, addEventListener() {}
    }
  });
  const run = script => vm.runInContext(script, context, { timeout: 30000 });
  run(`
    let now = 500000;
    Date.now = () => now;
    let seed = 113;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const click = id => $(id).onclick();
    const jump = (time = deadline) => { now = time; tick() };
    const start = () => {click('startPauseBtn');if(preparation)click('prepNow')};
    const wallMs = () => plannedSeconds()*1000 + session.filter(e=>e.switchSides).length*rounds*5000;
    const reset = () => click('resetBtn');
    const skip = () => click('skipBtn');
  `);
  program.runInContext(context, { timeout: 5000 });
  return run;
}

test('Both planning modes keep the elapsed time and the series limits', () => {
  boot()(`
    for (let minutes = 6; minutes <= 80; minutes++) {
      for (const [work, rest] of [[5,0],[30,10],[45,15],[90,30],[180,120]]) {
        for (const planMode of ['total','series']) {
          const s = makeSchedule({ totalMinutes: minutes, planMode, rounds: minutes % 13, work, rest });
          assert(s.count >= 1 && s.count <= 10 && s.size <= 12);
          assert(s.steady <= work && s.steady >= 5);
          assert(s.rests.every(x => x >= 0));
          assert.equal(s.rests.reduce((a,x) => a+x+s.steady,0),s.total);
          if (planMode === 'total') assert.equal(s.total,minutes*60);
          for (let r=0; r<s.count; r++) {
            const actual = s.rests.slice(r*s.size,(r+1)*s.size).reduce((a,x)=>a+x+s.steady,0);
            assert.equal(actual,s.lengths[r]+(r===s.count-1?s.tail:0));
            assert(s.lengths[r]>=360 && s.lengths[r]<=480);
          }
        }
      }
    }
  `);
});

test('Catalog, multiselect, chair and wall, recent history and body balance', () => {
  boot()(`
    assert.equal(pool('full').length,341);
    assert.equal($('zoneList').children.length,0);
    click('bodyweightQuick');
    const items = pool('full');
    assert.equal(items.length,307);
    assert(items.some(e => e.support==='wall') && items.some(e => e.equipment==='chair'));
    assert(items.every(e => gearFor(e).every(k=>k==='chair') && e.support!=='stable'));
    for (let i=0; i<100; i++) {
      const round = generate(items,'full',7);
      assert.equal(new Set(round.map(e=>e.area)).size,7);
    }
    const previous = session.slice();
    history=[{exercises:previous.map(e=>e.name)}];
    click('quickMix');
    assert(session.every(e=>!previous.includes(e)));
    click('quickConfig');
    for (const [id,keys] of [['bodyPartSelect',['legs','arms']],['effort',['medium','high']]]) {
      const {root,boxes} = multiControls.get(id);
      root.open = true; root.ontoggle();
      for (const box of boxes) if (keys.includes(box.value)) {
        box.checked = true; box.onchange();
      }
      root.children[1].children.at(-1).onclick();
    }
    assert.equal(selected,'legs|arms'); assert.equal(effort,'medium|high');
    assert(session.length && session.every(e=>items.includes(e)&&e.effort!=='low'&&e.zones.some(k=>k==='legs'||k==='arms')));
    $('zoneDetails').open=true; $('zoneDetails').ontoggle();
    $('exerciseSearch').value='  curl '; $('exerciseSearch').oninput();
    assert($('zoneList').children.some(r=>!r.hidden&&r.dataset.name.includes('curl')));
  `);
});

test('Delayed ticks, pause, recovery at the boundary, incomplete rounds and exports', () => {
  boot()(`
    planningChange({totalMinutes:14});
    const day='2026-01-03';
    load('full',false,day); start();
    jump(now+1234); start(); assert.equal(pauseMs,schedule.steady*1000-1234);
    jump(now+9999); start(); assert.equal(deadline-now,schedule.steady*1000-1234);
    now=deadline; skip();
    assert.equal(completed,1); assert.equal(phase,'rest');
    for(let i=0; running && i<100; i++) {
      if(phase==='work' && idx===1) skip();
      else jump();
    }
    assert.equal(phase,'done');assert.equal(history[0].rounds,0);
    assert.equal(history[0].count,session.length*2-2);assert(!plan[day]?.done);
    reset();start();jump(now+wallMs());
    assert.equal(history[0].rounds,2);assert.equal(history[0].duration,840);assert(plan[day].done);
    let output;downloadFile=(name,text)=>{output=text};
    tcx(history[0]);assert(output.includes('<TotalTimeSeconds>840</TotalTimeSeconds>'));
    click('backup');assert.equal(JSON.parse(output).history.length,2);
  `);
});

test('Reduced catalog and repeated exercises highlight exactly one interval', () => {
  boot()(`
    const active = () => $('exerciseList').children.filter(el=>el['aria-current']==='step');
    favoritesOnly=true;load('full');
    assert($('startPauseBtn').disabled);assert.equal($('timerDisplay').textContent,'00:00');
    toggleFavorite(exercises[0]);assert.equal(active().length,1);
    start();jump();assert.equal(active().length,1);assert.equal(active()[0],$('exerciseList').children[1]);
    jump(now+wallMs());assert.equal(active().length,0);
  `);
});

test('Cardio thresholds, lock and actual time spent in extended recovery', () => {
  boot()(`
    settings.targetMode='bpm';settings.hrAge=45;settings.hrZone=3;applyHRZone();
    assert.equal(settings.hrHigh,140);assert.equal(settings.hrLow,123);
    planningChange({totalMinutes:20});
    for (const seconds of [0,5,10,12,16,19,20]) {
      hrSamples=[];start();
      assert($('hrZoneSlider').disabled && $('weightInput').disabled);
      now=deadline-4000;ingestHR(145);now+=2000;ingestHR(145);now+=2000;ingestHR(145);tick();
      assert.equal(phase,'rest');assert.equal(remaining,20);
      now+=seconds*1000;skip();assert.equal(phase,'work');
      assert.equal(remaining,30-Math.max(0,seconds-10));reset();
    }
    hrSamples=[];start();
    for(let i=0;i<3;i++){ingestHR(160);tick();now+=2000}
    assert(!running);assert.equal(phase,'work');
  `);
});

test('A damaged collection or a full store does not block the timer', () => {
  boot({'trainer-history':'[null]','trainer-plan':'{"invalid":null}','trainer-favorites':'{}'},true)(`
    assert(!$('storageNotice').hidden);
    start();jump(now+wallMs());
    assert.equal(phase,'done');assert.equal(history.length,1);
  `);
});

test('Weight fallback and kcal target with no saved weight', () => {
  boot()(`
    assert.equal($('weightInput').value,'');
    assert.equal(rawKcal(12000),245);
    assert(!$('kcalMetric').hidden);
    $('weightInput').value='80';$('weightInput').onchange();
    assert.equal(rawKcal(12000),280);
    $('weightInput').value='';$('weightInput').onchange();
    assert.equal(rawKcal(12000),245);
    settings.targetMode='kcal';start();assert(running);
    jump(now+wallMs());
    assert(history[0].kcal>0 && history[0].referenceKg===70 && history[0].estimatedWeight);
  `);
});

test('Device language, offline exercise titles and stable favorite keys', () => {
  const saved = {};
  boot(saved,false,'it-CH')("assert(!EN); toggleFavorite(exercises[1])");
  for (const locale of ['en-US','fr-FR','de','es-MX']) {
    boot(saved,false,locale)(`
      assert(EN && favorites.has(exercises[1].name));
      assert.equal(exercises[1].title,'Alternating lunges');
      assert.equal(exercises.length,341);
      assert(exercises.every((e,i)=>e.title===englishMoves[i][0]&&e.desc===englishMoves[i][1]));
      assert.equal($('startPauseBtn').textContent,'Start');
      assert.equal(areaLabel('Braccia + Cardio'),'Arms + Cardio');
      assert.equal($('exerciseTitle').textContent,session[0].title);
    `);
  }
  boot(saved,false,'it')("assert(!EN && favorites.has('Affondi alternati'));assert.equal(exercises[1].title,'Affondi alternati')");
});

test('Compact workout estimate stays distinct from accrued kcal', () => {
  for (const language of ['it-IT','en-US']) {
    boot({},false,language)(`
      const expected = e => rawKcal(met(e)*work).toFixed(1);
      assert.equal($('intervalEstimate'),undefined);
      assert.equal(Number($('kcalActual').textContent),0);
      const total=Number($('kcalTotal').textContent);
      assert(total>Number(expected(session[0])));
      $('weightInput').value=90;$('weightInput').onchange();
      assert(Number($('kcalTotal').textContent)>total);
      start();jump();
      assert(phase==='rest' && !$('forecast').hidden);
      assert(Number($('kcalActual').textContent)>0);
      jump(now+wallMs());assert($('forecast').hidden);
    `);
  }
});

test('Catalog MET assignments and recovery are independent of tick frequency', () => {
 boot()(`
  assert.equal(exercises.length,341);
  assert(exercises.every(e=>Number.isFinite(met(e))&&met(e)>0&&/^02[0-9]{3}$/.test(e.metRef)));
  assert.equal(new Set(exercises.map(e=>e.kind)).size,4);
  const rope=exercises[95], plank=exercises[56], stretch=exercises[81];
  assert(met(rope)>met(plank)&&met(plank)>met(stretch));
  assert(recoveryEnergy(rope,30,10)>recoveryEnergy(plank,30,10));
  assert(recoveryEnergy(rope,30,10)>recoveryEnergy(rope,5,10));
  assert.equal(recoveryEnergy(rope,0,10),15);
  for(const minutes of [6,9,17,20,80]){
   planningChange({totalMinutes:minutes});
   const expected=plannedEnergy();
   start();
   while(running)jump(Math.min(deadline,now+3531));
   assert(Math.abs(expected-metSeconds)<1e-6);
   assert.equal(history[0].kcal,Math.round(rawKcal(expected)));
   reset();
  }
  start();skip();assert.equal(phase,'rest');
  jump(now+2000);assert.equal(metSeconds,3);start();
  const savedEnergy=metSeconds;jump(now+30000);assert.equal(metSeconds,savedEnergy);
 `);
});

test('Personal HR profile only adjusts matching complete cardio intervals with fresh samples', () => {
 boot()(`
  const e=exercises[79];
  const model={exercise:e.name,seconds:30,precedingRest:0,low:110,high:150,lowMet:5,highMet:8};
  const data={version:1,method:'indirect-calorimetry',validated:true,reference:'synthetic test only',kg:70,models:[model]};
  assert(validProfile(data));assert(!validProfile({...data,validated:false}));
  assert(!validProfile({...data,models:[{...model,exercise:exercises[56].name}]}));
  for(const scenario of ['normal','missing','outside','skipped','paused','wrongWeight','wrongRest','absent']){
   reset();hrSamples=[];session[0]=e;
   weight=scenario==='wrongWeight'?0:70;
   model.precedingRest=scenario==='wrongRest'?10:0;
   profile=scenario==='absent'?null:data;start();
   for(let i=0;i<30;i++){
    if(scenario!=='missing'||i<5)ingestHR(scenario==='outside'?170:130);
    if(i===5&&scenario==='paused'){start();start()}
    if(i===20&&scenario==='skipped'){skip();break}
    jump(now+1000);
   }
   assert.equal(correctedIntervals,scenario==='normal'?1:0,scenario);
   if(scenario==='normal')assert.equal(calibrationDelta,(6.5-met(e))*30);
   else assert.equal(calibrationDelta,0);
  }
 `);
});

test('First visit, decline, accept, local persistence, review and changed revision', () => {
 const saved={};
 const run=boot(saved,false,'it',true);
 run(`
   assert($('trainerContent').hidden && !$('terms').hidden && $('acceptTerms').disabled);
   click('acceptTerms');start();assert(!running&&!termsAccepted);
   click('declineTerms');assert(!$('termsDeclined').hidden && $('trainerContent').hidden);
   click('reviewTerms');assert(!$('termsCheck').checked);
 `);
 assert.equal(Object.keys(saved).length,0);
 run(`
   $('termsCheck').checked=true;$('termsCheck').onchange();click('acceptTerms');
   assert(termsAccepted && !$('trainerContent').hidden);
   click('openTerms');assert($('termsActions').hidden);click('termsBack');assert($('terms').hidden);
 `);
 assert.equal(saved['trainer-terms-version'],'1');
 boot(saved,false,'en',true)("assert(termsAccepted && $('terms').hidden)");
 saved['trainer-terms-version']='0';
 boot(saved,false,'it',true)("assert(!termsAccepted && $('trainerContent').hidden)");
 boot({},true,'it',true)(" $('termsCheck').checked=true;click('acceptTerms');assert(termsAccepted&&!$('storageNotice').hidden)");
});

test('Focus preserves filters, time, energy and the recovery preview', () => {
  boot()(`
    settings.targetMode='classic';bodyweightOnly=true;effort='medium|high';load('legs|arms');
    const choices=pool(selected).filter(x=>x.effort==='high'&&!pairs[x.name]);
    assert(choices.length>=2);session[0]=choices[0];session[1]=choices[1];
    start();assert(focusVisible);assert.equal($('fSteps').children.length,session.length);
    const end=deadline;jump(now+3000);const spent=metSeconds;assert(spent>0);
    assert(swapExercise());assert.notEqual(session[0],choices[0]);assert(pool(selected).includes(session[0]));
    assert.equal(deadline,end);assert.equal(metSeconds,spent);
    jump(end-5000);assert.equal($('focusView').dataset.state,'last');jump();
    assert.equal(phase,'rest');assert.equal($('fPhoto').alt,session[1].title);
    assert(swapExercise());const repl=session[1];jump();assert.equal(session[idx],repl);
    click('fPause');assert(!running);click('fPause');assert(running);
    reset();assert(!focusVisible);
  `);
});

test('Focus displays cardio hold and hides stale readings', () => {
  boot()(`
    settings.targetMode='bpm';settings.hrAge=45;settings.hrZone=3;applyHRZone();
    start();assert($('fSensor').hidden);
    for(let i=0;i<3;i++){ingestHR(160);tick();now+=2000}
    assert.equal($('focusView').dataset.state,'hold');assert(!$('fZones').hidden);
    now+=21000;focusTick();assert($('fSensor').hidden);
  `);
});

test('Focus entrance only runs on a fresh start with motion allowed', () => {
  boot()(`
    let motion=true, animations=[];
    window.matchMedia=query=>({matches:motion&&query==='(prefers-reduced-motion: no-preference)'});
    for(const id of ['focusView','fClock','fTitle','fPhoto','fSteps']){
      $(id).animate=(_,options)=>{animations.push(options.duration+options.delay);return {cancel(){}}};
    }
    start();assert.equal(animations.length,5);assert(Math.max(...animations)<=410);
    assert.equal(deadline-now,workNow*1000);
    click('fPause');click('fPause');assert.equal(animations.length,5);
    jump();assert.equal(animations.length,7);
    jump(now+1000);assert.equal(animations.length,7);
    reset();motion=false;start();assert.equal(animations.length,7);assert(running);
    reset();motion=true;start();assert.equal(animations.length,12);
  `);
});

test('Ten seconds of preparation are cancellable, unbilled and never replay on resume',()=>{
 boot()(`
  click('startPauseBtn');assert.equal($('prepTime').textContent,'10');
  now+=9000;prepTick();assert.equal($('prepTime').textContent,'1');
  assert(!running&&!startedAt);assert.equal(metSeconds,0);
  click('prepCancel');now+=2000;prepTick();assert(!running&&!preparation);
  click('startPauseBtn');const first=preparation.first;
  now+=10000;prepTick();assert(running&&session[0]===first);
  assert.equal(deadline-now,work*1000);assert.equal(activeSeconds,0);
  click('fPause');click('fPause');assert(!preparation&&running);
 `);
});

test('Navigation follows tab order and respects reduced motion',()=>{
 boot()(`
  const frames=[];
  window.matchMedia=()=>({matches:true});
  for(const id of ['timePanel','configSettings','calendarPage']){
   $(id).animate=keys=>{frames.push(keys[0].transform);return {cancel(){}}};
  }
  click('calendarOpen');click('timerTab');click('timerTab');click('circuitTab');
  assert.equal(frames.join(','),'translateX(14px),translateX(14px),translateX(-14px)');
  window.matchMedia=()=>({matches:false});click('timerTab');assert.equal(frames.length,3);
  assert(!$('timePanel').hidden);click('calendarBack');assert($('calendarPage').hidden);
 `);
});

test('Calories alone do not depend on HR settings, combined mode still respects them', () => {
  boot()(`
    settings.targetMode='kcal';settings.guardHR=false;
    settings.hrAge=null;settings.hrMaxOverride=null;settings.hrZone=5;applyHRZone();
    settings.targetKcal=2000;load('full');
    const light=pool('full').find(e=>rank(e)===1&&!pairs[e.name]&&
      pool('full').some(x=>x.area===e.area&&rank(x)===2&&!pairs[x.name]));
    assert(light);session=[light];idx=0;
    chooseExercise();assert.equal(rank(session[0]),2);
    settings.guardHR=true;session=[light];chooseExercise();assert.equal(session[0],light);
    settings.hrAge=40;applyHRZone();
    for(let i=0;i<3;i++){ingestHR(130);now+=2000}
    assert.equal(hr(),130);chooseExercise();assert.equal(session[0],light);
    settings.hrZone=3;applyHRZone();chooseExercise();assert.equal(rank(session[0]),2);
  `);
});

test('A higher calorie preview expires when the sensor goes stale during preparation', () => {
  boot()(`
    settings.targetMode='kcal';settings.guardHR=true;settings.hrAge=40;
    settings.hrZone=3;settings.targetKcal=2000;applyHRZone();load('full');
    const light=pool('full').find(e=>rank(e)===1&&!pairs[e.name]&&
      pool('full').some(x=>x.area===e.area&&rank(x)===2&&!pairs[x.name]&&!session.includes(x)));
    assert(light);session[0]=light;
    for(let i=0;i<3;i++){ingestHR(130);now+=2000}
    click('startPauseBtn');assert.equal(rank(preparation.first),2);
    now+=10000;prepTick();assert.equal(hr(),null);
    assert(running);assert.equal(session[0],light);assert.equal(metSeconds,0);
  `);
});

test('Heart-rate decisions use fresh boundaries and respect manual choices and predictions',()=>{
  boot()(`
    settings.targetMode='bpm';settings.hrAge=40;settings.hrZone=3;applyHRZone();
    load('full');const e=session[0];assert.equal(settings.hrHigh,144);
    activeSeconds=59;assert.equal(adjustmentDirection(e,110),0);
    activeSeconds=60;assert.equal(adjustmentDirection(e,110),1);
    assert.equal(adjustmentDirection(e,110,true),0);
    assert.equal(adjustmentDirection(e,145,true),-1);
    assert.equal(adjustmentDirection(e,null),0);
    settings.targetMode='kcal';settings.targetKcal=2000;settings.guardHR=true;
    assert.equal(adjustmentDirection(e,139),0);
    assert.equal(adjustmentDirection(e,130),1);
    learned[e.name+'|'+work]={n:3,delta:20};
    assert.equal(adjustmentDirection(e,130),-1);
    settings.targetMode='classic';assert.equal(adjustmentDirection(e,150),0);
  `);
});

test('A manual recovery selection can still be eased if BPM rises before work',()=>{
  boot()(`
    settings.targetMode='bpm';settings.hrAge=40;settings.hrZone=3;applyHRZone();
    load('full');start();jump();assert.equal(phase,'rest');
    const medium=pool('full').find(e=>rank(e)===2&&!pairs[e.name]&&
      pool('full').some(x=>x.area===e.area&&rank(x)===1&&!pairs[x.name]&&!session.includes(x)));
    assert(medium);session[1]=medium;swappedNext=1;
    now=deadline-4000;ingestHR(147);now+=2000;ingestHR(147);now+=2000;ingestHR(147);tick();
    assert.equal(phase,'work');assert.equal(rank(session[1]),1);
    assert.equal(session[1].area,medium.area);assert.equal(remaining,work);
  `);
});

test('Release metadata, offline resources and localized data stay aligned',()=>{
  const version=page.match(/name="trainer-version" content="([^"]+)"/)[1];
  assert(page.includes('<title>TRAINER '+version+'</title>'));
  const worker=readFileSync(join(__dirname,'..','sw.js'),'utf8');
  assert(worker.includes("const cacheName = prefix + '"+version+"'"));
  const manifest=JSON.parse(readFileSync(join(__dirname,'..','manifest.webmanifest'),'utf8'));
  const assets=[manifest.start_url.slice(2),'manifest.webmanifest','icon-180.png',...manifest.icons.map(i=>i.src)];
  for(const name of assets){
    assert(worker.includes("'"+name+"'"));
    assert(readFileSync(join(__dirname,'..',name)).length);
  }
  boot()(`
    assert.equal(exercises.length,englishMoves.length);
    assert.equal(new Set(exercises.map(x=>x.name)).size,341);
    for(const [name,desc] of englishMoves)assert(name&&desc);
  `);
});

test('Adaptive sessions complete on schedule and retain filters with changing BPM', () => {
  for (const modeName of ['classic','bpm','kcal','combined']) {
    boot()(`
      settings.targetMode='${modeName === 'combined'?'kcal':modeName}';
      settings.guardHR=${modeName === 'combined'};
      settings.hrAge=40;settings.hrZone=3;applyHRZone();
      planningChange({totalMinutes:20,planMode:'total',work:30,rest:10});
      bodyweightOnly=true;effort='medium|high';load('legs|arms');
      const allowed=new Set(pool(selected)), total=plannedSeconds();
      const begin=now;start();
      let switching=0;
      for(let t=0;running&&t<=total+session.length*rounds*5;t++){
        now=begin+t*1000;
        if(t%180<155)ingestHR([112,133,147][Math.floor(t/60)%3]);
        tick();
        if(changeSeconds) switching++;
        if(running) assert(allowed.has(session[idx]));
      }
      assert.equal(phase,'done');assert.equal(history[0].duration,total);
      assert.equal(now-begin,(total+switching)*1000);
      assert.equal(activeSeconds+recoverySeconds,total);assert(history[0].kcal>0);
      if(guard())assert(extraRest>0);else assert.equal(extraRest,0);
    `);
  }
});

test('Compact Home keeps the list, preparation, Focus photos and final summary',()=>{
  assert(!page.includes('id="demoImg"'));
  boot()(`
    assert($('sessionMessage').hidden);
    assert.equal($('exerciseList').children.length,session.length);
    click('startPauseBtn');assert.equal($('prepPhoto').src,preparation.first.media);
    click('prepNow');assert.equal($('fPhoto').src,session[0].media);
    jump();assert.equal(phase,'rest');assert.equal($('fPhoto').src,session[1].media);
    jump(now+wallMs());assert.equal(phase,'done');
    assert(!$('sessionMessage').hidden);assert($('exerciseTitle').textContent);
    reset();assert($('sessionMessage').hidden);
  `);
});

test('New bodyweight movements work without supports in both languages and effort filters',()=>{
  for(const lang of ['it-IT','en-US'])boot({},false,lang)(`
    bodyweightOnly=true;
    const added=exercises.slice(279,311);
    assert.equal(added.length,32);
    assert.equal(new Set(exercises.map(x=>x.media)).size,341);
    assert.equal(new Set(exercises.map(x=>x.title)).size,341);
    for(const level of ['medium','high']){
      effort=level;
      const usable=pool('full');
      assert.equal(usable.length,level==='medium'?117:93);
      assert.equal(usable.filter(e=>added.includes(e)).length,16);
      for(const e of added.filter(e=>e.effort===level)){
        assert(!e.support&&!gearFor(e).length&&e.title&&e.desc);
        assert(e.media.startsWith('data:image/webp;base64,'));
        assert(pool(e.area).includes(e));
      }
    }
    effort='medium|high';load('full');
    assert.equal(pool('full').length,210);
    assert.equal(new Set(generate(pool('full'), 'full',7).map(e=>e.area)).size,7);
  `);
});

test('All 30 advanced additions use no equipment and have localized Focus photos',()=>{
  for (const language of ['it','en']) boot({},false,language)(`
    bodyweightOnly=true;effort='high';load('full');
    const added=exercises.slice(311);
    assert.equal(added.length,30);
    assert.equal(pool('full').length,93);
    for(const e of added){
      assert(!gearFor(e).length&&!e.support&&e.effort==='high');
      assert(pool(e.area).includes(e)&&e.title&&e.desc&&e.media.startsWith('data:image/webp;base64,'));
    }
    start();assert(session.every(e=>pool('full').includes(e)));
  `);
});

test('Screen wake lock spans preparation, work and rest, and renews after release',async()=>{
  await boot()(`(async()=>{
    let requests=0;
    navigator.wakeLock={request:async type=>{
      assert.equal(type,'screen');requests++;
      return {released:false,addEventListener(_,fn){this.notify=fn},
        async release(){this.released=true;this.notify?.()}};
    }};
    click('startPauseBtn');await Promise.resolve();assert(wake&&preparation);
    click('prepNow');jump();assert.equal(phase,'rest');assert.equal(requests,1);
    await wake.release();assert(!wake&&wakeWarning);
    jump(now+1100);await Promise.resolve();assert(wake&&!wakeWarning);assert.equal(requests,2);
    document.hidden=true;hideWorkout();assert(!wake);
    document.hidden=false;restoreWorkout();await Promise.resolve();assert(wake);
    click('fPause');assert(!wake);click('fPause');await Promise.resolve();assert(wake);
    jump(now+wallMs());assert(!wake&&!running);
    click('startPauseBtn');await Promise.resolve();click('prepCancel');assert(!wake);
  })()`);
});

test('Delayed wake grants cannot outlive cancellation and denial retries are bounded',async()=>{
  await boot()(`(async()=>{
    let grant,requests=0,released=false;
    navigator.wakeLock={request:()=>new Promise(resolve=>{grant=resolve})};
    click('startPauseBtn');click('prepCancel');
    grant({async release(){released=true}});await Promise.resolve();await Promise.resolve();
    assert(released&&!wake);
    navigator.wakeLock.request=async()=>{requests++;throw Error('denied')};
    start();await Promise.resolve();assert(wakeWarning);assert(running);
    for(let i=0;i<5;i++)jump(now+100);
    assert.equal(requests,1);jump(now+600);await Promise.resolve();assert.equal(requests,2);
    $('keepScreen').checked=false;$('keepScreen').onchange();
    jump(now+5000);assert.equal(requests,2);assert(!wakeWarning);
  })()`);
});

test('Side switch gives two equal halves plus five unbilled seconds and cues only once',()=>{
 for(const lang of ['it','en'])boot({},false,lang)(`
   settings.targetMode='classic';session[0]=exercises[123];start();
   const begin=now;const cues=[];beep=k=>cues.push(k);
   jump(begin+14999);assert.equal(changeSeconds,0);
   jump(begin+15000);assert.equal(changeSeconds,5);assert.equal(activeSeconds,15);
   const spent=metSeconds;const left=$('totalRemaining').textContent;
   assert.equal($('focusView').dataset.state,'switch');
   assert($('fPhase').textContent.includes(EN?'Switch sides':'Cambio lato'));
   assert.equal($('fClock').textContent,'00:05');assert(!swapExercise());
   jump(begin+19000);assert.equal(changeSeconds,1);assert.equal(metSeconds,spent);
   assert.equal($('totalRemaining').textContent,left);assert.equal(cues.join(','),'change');
   jump(begin+20000);assert.equal(changeSeconds,0);assert.equal(remaining,15);
   assert.equal(sideStage,2);assert.equal(completed,0);
   jump(begin+35000);assert.equal(activeSeconds,30);assert.equal(completed,1);
   assert.equal(metSeconds,spent*2);assert.equal(phase,'rest');
 `);
});

test('Switch follows shortened work, can pause or end early, and clears on reset',()=>{
 boot()(`
   session[0]=exercises[122];start();jump(now+17000);assert.equal(changeSeconds,3);
   click('fPause');jump(now+20000);click('fPause');assert.equal(changeSeconds,3);
   jump(now+1000);assert.equal(changeSeconds,2);assert.equal(activeSeconds,15);
   click('fSkip');assert.equal(remaining,15);assert.equal(changeSeconds,0);
   jump();assert.equal(activeSeconds,30);assert.equal(completed,1);
   reset();session[0]=exercises[12];start();jump(now+15000);reset();
   assert.equal(changeSeconds,0);assert.equal(sideStage,0);
   settings.targetMode='bpm';settings.hrAge=45;settings.hrZone=3;applyHRZone();
   session[0]=exercises[0];session[1]=exercises[12];start();
   now=deadline-4000;ingestHR(145);now+=2000;ingestHR(145);now+=2000;ingestHR(145);tick();
   jump();assert.equal(workNow,20);jump(now+10000);assert.equal(changeSeconds,5);
   jump(now+15000);assert.equal(activeSeconds,50);assert.equal(completed,2);
 `);
});
test('Alternating and paired moves do not trigger, delayed ticks preserve the active clock',()=>{
 boot()(`
   assert(exercises.filter(e=>e.switchSides).length>40);
   assert(exercises.every(e=>!pairs[e.name]||!e.switchSides));
   for(const i of [1,37,159,281,285,291,317,325]){
     session[0]=exercises[i];start();jump(now+15000);assert.equal(changeSeconds,0);
     jump();assert.equal(completed,1);reset();
   }
   planningChange({work:31,rest:10});session[0]=exercises[121];start();
   const duration=workNow;const begin=now;
   jump(begin+duration*500+5500);assert.equal(activeSeconds,duration/2+.5);
   jump(begin+duration*1000+5000);assert.equal(activeSeconds,duration);
 `);
});
