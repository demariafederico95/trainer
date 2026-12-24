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
    focus() {}, addEventListener() {},
    append(...items) { this.children.push(...items); },
    prepend(item) { this.children.unshift(item); },
    replaceWith(item) { this.replacement = item; },
    replaceChildren(...items) { this.children = items; },
    add(item) { this.children.push(item); },
    getAttribute(key) { return this[key]; },
    setAttribute(key, value) { this[key] = value; }
  };
}

function boot(saved = {}, storageFull = false, language = 'it-IT') {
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
    assert, navigator: {language}, setInterval() {}, confirm: () => false, alert() {},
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
    const start = () => click('startPauseBtn');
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
    assert.equal(pool('full').length,279);
    assert.equal($('zoneList').children.length,0);
    click('bodyweightQuick');
    const items = pool('full');
    assert.equal(items.length,245);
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
    reset();start();jump(now+840000);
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
    jump(now+plannedSeconds()*1000);assert.equal(active().length,0);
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
    start();jump(now+plannedSeconds()*1000);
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
    jump(now+plannedSeconds()*1000);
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
      assert.equal(exercises.length,279);
      assert(exercises.every((e,i)=>e.title===englishMoves[i][0]&&e.desc===englishMoves[i][1]));
      assert.equal($('startPauseBtn').textContent,'Start');
      assert.equal(areaLabel('Braccia + Cardio'),'Arms + Cardio');
      assert.equal($('exerciseTitle').textContent,session[0].title);
    `);
  }
  boot(saved,false,'it')("assert(!EN && favorites.has('Affondi alternati'));assert.equal(exercises[1].title,'Affondi alternati')");
});

test('Workout estimate and individual work interval are distinct from accrued kcal', () => {
  for (const language of ['it-IT','en-US']) {
    boot({},false,language)(`
      const expected = e => rawKcal(met(e)*work).toFixed(1);
      const interval = () => $('intervalEstimate').textContent.replace(',','.');
      assert(interval().includes(expected(session[0])+' kcal'));
      assert.equal(Number($('kcalActual').textContent),0);
      const total=Number($('kcalTotal').textContent);
      assert(total>Number(expected(session[0])));
      $('weightInput').value=90;$('weightInput').onchange();
      assert(Number($('kcalTotal').textContent)>total);
      start();jump();
      assert(phase==='rest'&&interval().includes(expected(session[1])+' kcal'));
      assert(Number($('kcalActual').textContent)>0);
      jump(now+plannedSeconds()*1000);assert($('forecast').hidden);
    `);
  }
});
