const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync('index.html', 'utf8');
const script = fs.readFileSync('console.js', 'utf8');
const routine = JSON.parse(fs.readFileSync('schedule.json', 'utf8'));
const routineScript = script.slice(script.indexOf('// Routine data'));
const sandbox = {Intl, Date, document: {getElementById:()=>({}), querySelector:()=>({})}};
vm.createContext(sandbox);
vm.runInContext(routineScript.slice(0, routineScript.indexOf('const nowCard')), sandbox);
sandbox.configureTimeZone(routine);
const entries = sandbox.normalizeRoutine(routine).sections.flatMap(section => section.items);
const state = (day, time) => sandbox.getScheduleState(new Date(`${day}T${time}:00+07:00`), entries);
const id = event => event?.id;

test('every schedule row has a unique ID and valid explicit timing', () => {
  assert.equal(entries.length,36);
  assert.equal(new Set(entries.map(entry=>entry.id)).size,36);
  for (const entry of entries) {
    assert(entry.start >= 0 && entry.start < 1440 && entry.end > entry.start && entry.end <= 2880);
    assert(entry.days.every(day=>day>=0 && day<=6));
  }
});
test('training changes to the shake at 7:30 AM and shower at 7:35', () => {
  let current = state('2026-12-08','06:54');
  assert.equal(id(current.current),'activity-gym');
  assert.equal(id(current.next),'activity-protein-shake');
  assert.equal(current.until,450);
  assert.equal(id(state('2026-12-08','07:30').current),'activity-protein-shake');
  assert.equal(id(state('2026-12-08','07:35').current),'activity-shower');
});
test('Wednesday swaps the gym for Muay Lao and weekends follow their own morning', () => {
  assert.equal(id(state('2026-12-09','06:24').current),'activity-wednesday-coffee-snack');
  assert.equal(id(state('2026-12-09','06:24').next),'activity-muay-lao-wednesday');
  assert.equal(id(state('2026-12-09','06:12').current),'activity-wednesday-coffee-snack');
  // Saturday has a 7:00 alarm after a 10 PM Friday bedtime; Sunday is a rest day with no alarm and a slow morning.
  assert.equal(id(state('2026-12-12','06:00').current),'activity-weekend-sleep');
  assert.equal(state('2026-12-12','06:00').until,420);
  assert.equal(id(state('2026-12-12','07:00').current),'activity-weekend-wake');
  assert.equal(id(state('2026-12-13','06:30').current),'activity-saturday-sleep');
  assert.equal(state('2026-12-13','06:30').until,450);
  assert.equal(id(state('2026-12-13','07:30').current),'activity-sunday-breakfast');
  assert.equal(state('2026-12-13','07:30').until,540);
  assert.equal(id(state('2026-12-12','07:30').current),'activity-saturday-breakfast');
  assert.equal(state('2026-12-12','08:10').current,null);
  assert.equal(id(state('2026-12-12','08:30').current),'activity-saturday-shower');
  assert.equal(id(state('2026-12-12','15:00').current),'activity-muay-lao-saturday');
  assert.equal(id(state('2026-12-12','16:10').current),'activity-saturday-snack');
  assert.equal(state('2026-12-12','16:20').current,null);
  assert.equal(id(state('2026-12-12','16:30').current),'activity-monday-prep');
  // Sunday afternoon is open: nothing between lunch and dinner.
  assert.equal(state('2026-12-13','12:30').current,null);
  assert.equal(id(state('2026-12-13','12:30').next),'activity-dinner');
  assert(!entries.some(entry=>entry.id==='activity-walking'));
  assert.equal(id(state('2026-12-09','07:00').current),'activity-muay-lao-wednesday');
  assert.equal(id(state('2026-12-09','08:00').current),'activity-wednesday-shake');
  assert.equal(id(state('2026-12-09','08:05').current),'activity-wednesday-shower');
  assert.equal(id(state('2026-12-09','08:15').current),'activity-wednesday-shower');
  assert.equal(state('2026-12-09','08:25').current,null);
  assert.equal(id(state('2026-12-09','08:30').current),'activity-breakfast');
});
test('lunch interrupts office time; the optional snack runs alongside it', () => {
  assert.equal(id(state('2026-12-08','11:59').current),'activity-office');
  assert.equal(state('2026-12-08','11:59').until,720);
  assert.equal(id(state('2026-12-08','12:00').current),'activity-lunch');
  assert.equal(id(state('2026-12-08','12:30').current),'activity-office');
  assert.equal(state('2026-12-08','12:30').until,1050);
  assert.equal(state('2026-12-08','15:13').until,1050);
  assert.equal(id(state('2026-12-08','15:30').current),'activity-office');
  assert.equal(id(state('2026-12-08','15:30').also),'activity-snack');
  assert.equal(id(state('2026-12-08','15:45').current),'activity-office');
});
test('weekend teaching runs only on dates with a running class', () => {
  for (const day of ['2026-12-19','2027-01-17']) {
    assert.equal(id(state(day,'09:00').current),'activity-weekend-teaching');
    assert.equal(id(state(day,'12:00').current),'activity-weekend-lunch');
  }
  // Before each term starts the block disappears, from the Now card and the timeline.
  assert.equal(state('2026-12-12','09:00').current,null);
  assert.equal(state('2026-12-13','09:00').current,null);
  assert.equal(state('2027-01-10','09:00').current,null);
  assert.equal(id(state('2026-12-13','08:55').next),'activity-weekend-lunch');
  assert.equal(id(state('2026-12-08','09:00').current),'activity-office');
});
test('Friday has no evening teaching and gaps show free time', () => {
  assert.equal(state('2026-12-11','17:30').current,null);
  assert.equal(id(state('2026-12-11','17:30').next),'activity-dinner');
  assert.equal(state('2026-12-08','08:00').current,null);
  assert.equal(id(state('2026-12-08','08:00').next),'activity-office');
});
test('sleep spans midnight, including Sunday into Monday', () => {
  for (const day of ['2026-12-08','2026-12-14']) {
    const overnight = state(day,'00:00');
    assert.equal(id(overnight.current),'activity-sleep');
    assert.equal(overnight.until,360);
    assert.equal(id(overnight.next),'activity-wake');
    assert.equal(id(state(day,'06:00').current),'activity-wake');
  }
  const late = state('2026-12-13','23:59');
  assert.equal(late.until,1800);
  assert.equal(sandbox.scheduleDayLabel(late.next.start),'Tomorrow · ');
});
test('time follows Vientiane regardless of the browser timezone', () => {
  const result=sandbox.getScheduleState(new Date('2026-12-07T23:54:00Z'), entries);
  assert.equal(id(result.current),'activity-gym');
  assert.equal(sandbox.formatScheduleTime(0),'12:00 AM');
  assert.equal(sandbox.formatScheduleTime(720),'12:00 PM');
  assert.equal(sandbox.formatScheduleTime(1770),'5:30 AM');
});


// Minimal DOM for exercising the real JSON loader, renderer, and UI update functions.
class Element {
  constructor(tag='div') { this.tagName=tag; this.children=[]; this.attributes={}; this.className=''; this.hidden=false; this._text=''; }
  set textContent(value) { this._text=String(value); this.children=[]; }
  get textContent() { return this._text+this.children.map(child=>child.textContent).join(''); }
  get hash() { return this.href?.startsWith('#')?this.href:''; }
  get classList() {
    return {contains:name=>this.className.split(' ').includes(name),toggle:(name,on)=>{
      const names=new Set(this.className.split(' ').filter(Boolean));
      on?names.add(name):names.delete(name); this.className=[...names].join(' ');
    }};
  }
  setAttribute(name,value) { this.attributes[name]=value; }
  removeAttribute(name) { delete this.attributes[name]; }
  appendChild(child) {
    if (child.tagName==='#fragment') for (const node of [...child.children]) this.appendChild(node);
    else { child.parent=this; this.children.push(child); }
    return child;
  }
  replaceChildren(...children) { this.children=[]; this._text=''; for (const child of children) this.appendChild(child); }
  contains(element) { return this===element || this.children.some(child=>child.contains(element)); }
  matches(selector) { return selector.startsWith('.')?this.classList.contains(selector.slice(1)):selector.startsWith('#')?this.id===selector.slice(1):this.tagName===selector; }
  querySelectorAll(selector) {
    const pieces=selector.split(' '), last=pieces.pop(), found=[];
    const walk=node=>{for(const child of node.children){
      if(child.matches(last)) {
        let ancestor=child.parent, i=pieces.length-1;
        while(ancestor && i>=0) { if(ancestor.matches(pieces[i])) i--; ancestor=ancestor.parent; }
        if(i<0) found.push(child);
      }
      walk(child);
    }};
    walk(this); return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  cloneNode(deep) {
    const copy=Object.assign(new Element(this.tagName),{className:this.className,attributes:{...this.attributes},_text:this._text});
    if(deep) for(const child of this.children) copy.appendChild(child.cloneNode(true));
    return copy;
  }
  getBoundingClientRect() { return {top:1000}; }
  scrollIntoView() { this.scrolled=true; }
  addEventListener(name, listener) { (this.listeners ??= {})[name] = listener; }
  click() { if (!this.disabled) this.listeners?.click?.(); }
  remove() { this.parent.children=this.parent.children.filter(child=>child!==this); }
  focus() { this.focused=true; }
  showModal() { this.open=true; }
}
function createPage(data=routine, status=200) {
  const root=new Element(), errors=[];
  for (const id of ['toggle-done','nutrition','nutrition-toggle','nutrition-details','previous-day','next-day','back-today','day-picker','schedule-date','week-days','now','now-label','now-also','now-place','now-activity','next-activity','now-icon','now-time','now-until','now-track','now-from','now-to','next-icon','next-time','download-schedule','workout-dialog','workout-day','workout-title','workout-muscle','workout-exercises','workout-empty',...html.matchAll(/<symbol id="([^"]+)"/g)].map(value=>typeof value==='string'?value:value[1])) {
    const element=new Element();element.id=id;root.appendChild(element);
  }
  for(const name of ['now-zone','timeline',]) {const element=new Element();element.className=name;root.appendChild(element);}
  const document={body:root,hidden:false,documentElement:{scrollHeight:3000},querySelector:s=>root.querySelector(s),querySelectorAll:s=>root.querySelectorAll(s),getElementById:id=>root.querySelector(`#${id}`),createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text}),createDocumentFragment:()=>new Element('#fragment'),addEventListener(){}};
  const window={scrollY:0,innerHeight:800,location:{hash:''},addEventListener(){},requestAnimationFrame(){}};
  const context={document,window,Intl,Date,setInterval(){},fetch:async()=>({ok:status===200,status,json:async()=>data}),console:{error:(...args)=>errors.push(args)}};
  vm.createContext(context);
  vm.runInContext(routineScript.replace(/loadRoutine\(\);\s*$/, ''),context);
  return {context,document,window,errors};
}

test('JSON loader renders all rows, sections, colored icons, and time periods', async () => {
  const {context,document,errors}=createPage();
  await context.loadRoutine();
  assert.equal(errors.length,0);
  assert.equal(document.querySelectorAll('.timeline .item').length,36);
  assert.equal(document.querySelectorAll('.timeline .phase').length,5);
  context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(document.getElementById('activity-gym').querySelector('time').textContent,'6:30–7:30 AM');
  assert.equal(document.getElementById('activity-gym').querySelector('.time-period').textContent,'AM');
  assert.equal(document.getElementById('activity-gym').querySelector('use').attributes.href,'#icon-squat');
  assert.equal(document.querySelector('.timeline').attributes['aria-busy'],'false');
});
test('card, activity links, and current markers stay in sync', async () => {
  const {context,document}=createPage(); await context.loadRoutine();
  const update=(day,time)=>context.updateActivity(new Date(`${day}T${time}:00+07:00`));
  update('2026-12-08','06:54');
  assert.equal(document.getElementById('now').hidden,false);
  assert.equal(document.getElementById('now-activity').href,'#activity-gym');
  assert.equal(document.getElementById('now-until').textContent,'36 min left');
  assert.equal(document.getElementById('now-from').textContent,'6:30 AM');
  assert.equal(document.getElementById('now-to').textContent,'7:30 AM');
  assert(document.getElementById('activity-wake').classList.contains('is-past'));
  assert(!document.getElementById('activity-shower').classList.contains('is-past'));
  assert.equal(document.getElementById('next-activity').href,'#activity-protein-shake');
  assert(document.getElementById('activity-gym').classList.contains('is-current'));
  update('2026-12-08','17:45');
  assert.equal(document.getElementById('now-activity').href,'#activity-teaching');
  update('2026-12-11','17:45');
  assert.equal(document.getElementById('now-activity').textContent,'Free time');
  assert.equal(document.getElementById('next-activity').href,'#activity-dinner');
  assert(document.querySelectorAll('.item').every(row=>!row.classList.contains('is-current')));
  update('2026-12-13','23:59');
  assert.equal(document.getElementById('now-activity').textContent,'Sleep');
  assert.equal(document.getElementById('next-time').textContent,'Tomorrow\n6:00 AM');
});
test('editing JSON updates the timeline and Now card together',async()=>{
  const changed=structuredClone(routine);
  changed.sections[0].items[2].title='Strength training';
  changed.sections[0].items.push({id:'activity-extra',title:'Morning walk',start:'08:00',end:'08:15',icon:'walk',color:'mint'});
  const {context,document}=createPage(changed); await context.loadRoutine();
  context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(document.getElementById('activity-gym').querySelector('b').textContent,'Strength training');
  assert.equal(document.getElementById('now-activity').textContent,'Strength training');
  assert.equal(document.querySelectorAll('.item').length,37);
});
test('JSON timezone controls the clock and activity selection',async()=>{
  const changed=structuredClone(routine); changed.timezone='UTC';changed.timezoneLabel='UTC';
  const {context,document}=createPage(changed); await context.loadRoutine();
  const date=new Date('2026-12-08T06:54:00Z'); context.updateActivity(date);
  assert.equal(document.getElementById('now-time').textContent,'6:54 AM');
  assert.equal(document.getElementById('now-activity').href,'#activity-gym');
  assert.equal(document.querySelector('.now-zone').textContent,'UTC');
});
test('direct activity links scroll after the asynchronous routine render',async()=>{
  const {context,document,window}=createPage(); window.location.hash='#activity-gym';await context.loadRoutine();
  assert.equal(document.getElementById('activity-gym').scrolled,true);
});
test('invalid JSON timing, weekday, or duplicate IDs are rejected',()=>{
  for(const change of [item=>item.start='25:00',item=>item.days=['funday'],item=>item.id='activity-wake',item=>item.end=item.start]) {
    const changed=structuredClone(routine);change(changed.sections[0].items[1]);
    assert.throws(()=>sandbox.normalizeRoutine(changed));
  }
});
test('load and validation failures show a concise error with no stale Now card',async()=>{
  for(const [data,status] of [[routine,404],[{sections:[]},200]]) {
    const {context,document,errors}=createPage(data,status);await context.loadRoutine();
    assert.equal(document.querySelector('.timeline').textContent,'Schedule unavailable. Please reload.');
    assert.equal(document.getElementById('now').hidden,true);
    assert.equal(document.querySelector('.timeline').attributes['aria-busy'],'false');
    assert.equal(errors.length,1);
  }
});

test('a sparse weekly routine labels the next activity beyond tomorrow correctly',()=>{
  const single=[{id:'activity-weekly',start:540,end:600,days:[1]}];
  const result=sandbox.getScheduleState(new Date('2026-12-08T10:00:00+07:00'),single);
  assert.equal(result.current,null);
  assert.equal(result.next.start,6*1440+540);
  assert.equal(sandbox.scheduleDayLabel(result.next.start),'In 6 days · ');
});

function addEmbeddedRoutine(page) {
  const embedded=new Element('script');
  embedded.textContent=html.match(/<script id="schedule-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const get=page.document.getElementById;
  page.document.getElementById=id=>id==='schedule-data'?embedded:get(id);
}
test('the embedded preview routine is generated from schedule.json',()=>{
  const data=JSON.parse(html.match(/<script id="schedule-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data,routine);
});
test('blocked JSON requests, missing files, and HTML preview responses use the embedded routine',async()=>{
  for(const fail of [
    async()=>{throw new TypeError('Failed to fetch')},
    async()=>({ok:false,status:404}),
    async()=>({ok:true,json:async()=>{throw new SyntaxError('Unexpected token <')}})
  ]) {
    const page=createPage();addEmbeddedRoutine(page);page.context.fetch=fail;
    await page.context.loadRoutine();
    assert.equal(page.errors.length,0);
    assert.equal(page.document.querySelectorAll('.timeline .item').length,36);
    assert.equal(page.document.getElementById('now').hidden,false);
    assert.match(page.document.getElementById('now-time').textContent,/^\d{1,2}:\d{2} [AP]M$/);
    assert.equal(page.document.querySelectorAll('.timeline .phase').length,5);
  }
});
test('opening index.html directly works without making a JSON request',async()=>{
  const page=createPage();addEmbeddedRoutine(page);page.window.location.protocol='file:';
  let fetched=false;
  page.context.fetch=async()=>{fetched=true;throw new TypeError('File URL fetch is unsupported')};
  await page.context.loadRoutine();
  assert.equal(fetched,false);
  assert.equal(page.errors.length,0);
  assert.equal(page.document.querySelectorAll('.timeline .item').length,36);
});
test('a served schedule.json takes precedence over the generated fallback',async()=>{
  const changed=structuredClone(routine);changed.sections[0].items[0].title='Updated wake routine';
  const page=createPage(changed);addEmbeddedRoutine(page);await page.context.loadRoutine();
  assert.equal(page.document.getElementById('activity-wake').querySelector('b').textContent,'Updated wake routine');
});

test('plain text export includes every section, time, weekday, note, and baseline',()=>{
  const {context}=createPage();
  const normalized=sandbox.normalizeRoutine(routine);
  const text=context.buildRoutineText(normalized,['Zero alcohol.']);
  assert(text.startsWith('MAXON AGENDA\r\nDaily schedule\r\nTimezone: Vientiane (Asia/Vientiane)'));
  for(const section of normalized.sections) {
    assert(text.includes(section.title.toUpperCase()));
    for(const item of section.items.filter(item=>!item.nowOnly)) {
      assert(text.includes(item.title));
      if(item.note) assert(text.includes(item.note));
    }
  }
  assert(text.includes('6:30 AM - 7:30 AM  Gym\r\n  Days: Monday, Tuesday, Thursday, Friday'));
  assert(text.includes('9:30 PM - 6:00 AM (next day)  Sleep'));
  assert(text.includes('Days: Every day'));
  assert(text.includes('DAILY BASELINE\r\n--------------\r\n- Zero alcohol.'));
  assert(!text.includes('<span'));
});
test('download button saves a UTF-8 txt file from the loaded routine and releases the URL',async()=>{
  const changed=structuredClone(routine);changed.sections[0].items[0].title='Updated wake routine';
  for(const fallback of [false,true]) {
    const page=createPage(changed,fallback?404:200);
    if(fallback) addEmbeddedRoutine(page);
    let blob,link,revoked,cleanup;
    page.context.Blob=Blob;
    page.context.URL={createObjectURL:value=>{blob=value;return 'blob:test'},revokeObjectURL:value=>{revoked=value}};
    page.window.setTimeout=fn=>{cleanup=fn};
    const create=page.document.createElement;
    page.document.createElement=tag=>{const element=create(tag);if(tag==='a')link=element;return element};
    await page.context.loadRoutine();
    const button=page.document.getElementById('download-schedule');
    assert.equal(button.disabled,false);
    button.click();
    assert.equal(link.download,'maxon-os-schedule.txt');
    assert.equal(link.href,'blob:test');
    assert.equal(blob.type,'text/plain;charset=utf-8');
    assert((await blob.text()).includes(fallback?'Wake up':'Updated wake routine'));
    assert(!page.document.body.children.includes(link));
    assert.equal(revoked,undefined);
    cleanup();assert.equal(revoked,'blob:test');
  }
});
test('download remains unavailable when no routine can load',async()=>{
  const page=createPage(routine,404);
  await page.context.loadRoutine();
  assert.equal(page.document.getElementById('download-schedule').disabled,true);
  assert.doesNotThrow(()=>page.context.downloadRoutine());
});

test('Work contains office, breakfast, lunch, and snack; weekend items live in Daytime',async()=>{
  const work=routine.sections.find(section=>section.title==='Work');
  assert.deepEqual(work.items.map(item=>item.id),['activity-office','activity-breakfast','activity-lunch','activity-snack']);
  const daytime=routine.sections.find(section=>section.title==='Daytime');
  assert.deepEqual(daytime.items.map(item=>item.id),['activity-weekend-lunch','activity-muay-lao-saturday','activity-saturday-snack','activity-monday-prep']);
  const page=createPage();await page.context.loadRoutine();
  const section=page.document.getElementById(work.id);
  for(const id of ['activity-office','activity-lunch','activity-snack']) assert(section.contains(page.document.getElementById(id)));
  page.context.updateActivity(new Date('2026-12-08T12:15:00+07:00'));
  assert.equal(page.document.getElementById('now-activity').href,'#activity-lunch');
  assert(page.document.getElementById('activity-lunch').classList.contains('is-current'));
});
function routineWithWorkouts() {
  const data=structuredClone(routine);
  const gym=data.sections.flatMap(section=>section.items).find(item=>item.id==='activity-gym');
  gym.days=["monday","tuesday","thursday","friday"];
  gym.workouts={};
  for(const day of gym.days) gym.workouts[day]={muscleGroup:`${day} muscle group`,exercises:[`${day} exercise one — 3 x 8`,`${day} exercise two — 3 x 10`]};
  return data;
}
test('Gym displays today’s muscle group and the next training day on rest days',async()=>{
  const page=createPage(routineWithWorkouts());await page.context.loadRoutine();
  const summary=page.document.getElementById('activity-gym').querySelector('.workout-summary');
  page.context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(summary.textContent,'Tuesday · tuesday muscle group');
  page.context.updateActivity(new Date('2026-12-09T06:24:00+07:00'));
  assert.equal(summary.textContent,'Next: Thursday · thursday muscle group');
  page.context.updateActivity(new Date('2026-12-13T06:24:00+07:00'));
  assert.equal(summary.textContent,'Next: Monday · monday muscle group');
});
test('View workout opens an ordered overview and changing day updates its exercises',async()=>{
  const page=createPage(routineWithWorkouts());await page.context.loadRoutine();
  const row=page.document.getElementById('activity-gym');
  row.querySelector('.workout-overview').click();
  assert.equal(page.document.getElementById('workout-dialog').open,true);
  const day=page.document.getElementById('workout-day');
  assert.deepEqual(day.children.map(option=>option.value),['monday','tuesday','thursday','friday']);
  day.value='thursday';day.listeners.change();
  assert.equal(page.document.getElementById('workout-title').textContent,'Thursday workout');
  assert.equal(page.document.getElementById('workout-muscle').textContent,'thursday muscle group');
  assert.deepEqual(page.document.getElementById('workout-exercises').children.map(item=>[item.tagName,item.textContent]),[
    ['li','thursday exercise one — 3 x 8'],['li','thursday exercise two — 3 x 10']
  ]);
  assert.equal(page.document.getElementById('workout-empty').hidden,true);
});
test('missing workout details remain empty rather than displaying an invented program',async()=>{
  const data=structuredClone(routine);
  data.sections[0].items[2].workouts={monday:{name:'',exercises:[]}};
  const page=createPage(data);await page.context.loadRoutine();
  page.document.getElementById('activity-gym').querySelector('.workout-overview').click();
  assert.equal(page.document.getElementById('workout-muscle').textContent,'Muscle group not set');
  assert.equal(page.document.getElementById('workout-exercises').children.length,0);
  assert.equal(page.document.getElementById('workout-empty').hidden,false);
});
test('text export includes muscle groups and exercise numbers in configured order',()=>{
  const page=createPage();
  const normalized=sandbox.normalizeRoutine(routineWithWorkouts());
  const text=page.context.buildRoutineText(normalized);
  assert(text.includes('  Monday: monday muscle group\r\n    1. monday exercise one — 3 x 8\r\n    2. monday exercise two — 3 x 10'));
});
test('workouts reject unknown weekdays and invalid exercise lists',()=>{
  const invalidDay=routineWithWorkouts();
  invalidDay.sections[0].items[2].workouts.funday={muscleGroup:'Invalid day',exercises:[]};
  assert.throws(()=>sandbox.normalizeRoutine(invalidDay));
  const invalidExercise=routineWithWorkouts();
  invalidExercise.sections[0].items[2].workouts.monday.exercises=[''];
  assert.throws(()=>sandbox.normalizeRoutine(invalidExercise));
});

test('the supplied weekly plan preserves workout names and exercise order',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const gym=sandbox.normalizeRoutine(routine).sections[0].items[2];
  assert.equal(gym.workouts.monday.muscleGroup,'Arms Specialization');
  assert.equal(gym.workouts.tuesday.muscleGroup,'Legs + Core');
  assert.equal(gym.workouts.thursday.muscleGroup,'Upper Push');
  assert.equal(gym.workouts.friday.muscleGroup,'Upper Pull');
  const expectedCounts={monday:8,tuesday:7,thursday:7,friday:7};
  for(const [day,count] of Object.entries(expectedCounts)) assert.equal(gym.workouts[day].exercises.length,count);
  page.context.openWorkout(gym,new Date('2026-12-07T06:54:00+07:00'));
  assert.equal(page.document.getElementById('workout-muscle').textContent,'Arms Specialization');
  const list=page.document.getElementById('workout-exercises').children;
  assert.equal(list[0].textContent,'EZ-Bar Biceps Curl');
  assert.equal(list[7].textContent,"Farmer's Carry");
  assert.equal(page.document.getElementById('workout-day').children.length,4);
  page.context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(page.document.getElementById('activity-gym').querySelector('.workout-summary').textContent,'Tuesday · Legs + Core');
});
test('browsing workouts changes the preview badge independently of the live workout',async()=>{
  const page=createPage();
  await page.context.loadRoutine();
  const date=new Date('2026-12-08T06:54:00+07:00');
  vm.runInContext("chosenDay='2026-12-11'",page.context);
  page.context.updateActivity(date);
  const badge=id=>page.document.getElementById(id).querySelector('use').attributes.href;
  assert.equal(badge('activity-gym'),'#icon-pulldown');
  assert.equal(badge('now-icon'),'#icon-squat');
  const gym=sandbox.normalizeRoutine(routine).sections[0].items[2];
  page.context.openWorkout(gym,date);
  const picker=page.document.getElementById('workout-day');
  for(const [day,session] of Object.entries(gym.workouts)){
    picker.value=day;
    picker.listeners.change();
    assert.equal(badge('workout-muscle'),'#icon-'+session.icon);
    assert(page.document.getElementById('icon-'+session.icon));
  }
});
test('Wednesday has no gym session and the overview skips it',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const gym=sandbox.normalizeRoutine(routine).sections[0].items[2];
  assert.equal(gym.workouts.wednesday,undefined);
  const date=new Date('2026-12-09T07:15:00+07:00');
  page.context.openWorkout(gym,date);
  assert(!page.document.getElementById('workout-day').children.some(item=>item.value==='wednesday'));
  page.context.updateActivity(date);
  assert.equal(page.document.getElementById('activity-gym').querySelector('.workout-summary').textContent,'Next: Thursday · Upper Push');
  assert.equal(page.document.getElementById('now-activity').href,'#activity-muay-lao-wednesday');
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  assert(!text.includes('Wednesday: Recovery'));
});
test('Up next skips optional activities and optional weekday workouts', async () => {
  const {context,document}=createPage();
  await context.loadRoutine();
  const next=document.getElementById('next-activity');
  for(const [time,label,target,start] of [
    ['06:05','Americano + Banana','activity-wednesday-coffee-snack','6:10 AM'],
    ['06:25','Muay Lao class','activity-muay-lao-wednesday','7:00 AM'],
    ['15:25','Teaching · Lets Talk 1','activity-teaching','5:30 PM']
  ]) {
    context.updateActivity(new Date(`2026-12-09T${time}:00+07:00`));
    assert.equal(next.textContent,label);
    assert.equal(next.href,'#'+target);
    assert.equal(document.getElementById('next-time').textContent,start);
  }
});
test('optional activities are marked next to their names and in current labels and downloads',async()=>{
  const page=createPage();await page.context.loadRoutine();
  assert.equal(page.document.getElementById('activity-coffee').querySelector('b').textContent,'Americano (optional)');
  assert.equal(page.document.getElementById('activity-snack').querySelector('b').textContent,'Snack Time (optional)');
  assert.equal(page.document.getElementById('activity-gym').querySelector('b').textContent,'Gym');
  page.context.updateActivity(new Date('2026-12-08T06:00:00+07:00'));
  assert.equal(page.document.getElementById('next-activity').textContent,'Gym');
  page.context.updateActivity(new Date('2026-12-08T06:15:00+07:00'));
  assert.equal(page.document.getElementById('now-activity').textContent,'Americano (optional)');
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  assert(text.includes('Americano (optional)'));
  assert(text.includes('Snack Time (optional)'));
  assert(!text.includes('Gym (optional)'));
});

function routineWithClasses() {
  const data=structuredClone(routine);
  const items=data.sections.flatMap(section=>section.items);
  items.find(item=>item.id==='activity-teaching').classes=[
    {name:'Term A class',startDate:'2026-10-01',finalExamDate:'2026-12-08'},
    {name:'Term B class',startDate:'2026-12-09',finalExamDate:'2027-03-09'}
  ];
  items.find(item=>item.id==='activity-weekend-teaching').classes=[
    {name:'Weekend class',startDate:'2026-11-01',finalExamDate:'2027-01-31'}
  ];
  return data;
}
test('Tuesday teaching displays and exports the supplied room and final exam',async()=>{
  const page=createPage();await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-08T17:30:00+07:00'));
  const row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('h4').textContent,'Conversation AI Slop Book');
  assert.equal(row.querySelector('.class-room').textContent,'Room 304');
  assert.equal(row.querySelector('.class-final').textContent,'Final exam: Jan 19, 2027');
  assert(page.context.buildRoutineText(sandbox.normalizeRoutine(routine)).includes('Class: Conversation AI Slop Book\r\n    Room: 304\r\n    Days: Tuesday'));
});
test('teaching shows the current class and its inclusive final-exam date',async()=>{
  const page=createPage(routineWithClasses());await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-08T17:45:00+07:00'));
  const row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('h4').textContent,'Term A class');
  assert.equal(row.querySelector('.class-final').textContent,'Final exam: Dec 8, 2026 · Today');
  assert(row.querySelector('.class-final').classList.contains('is-today'));
  assert.equal(page.document.getElementById('now-activity').textContent,'Teaching · Term A class');
});
test('class terms roll over using Vientiane calendar dates',async()=>{
  const page=createPage(routineWithClasses());await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-08T17:00:00Z'));
  const row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('h4').textContent,'Term B class');
  assert.equal(row.querySelector('.class-final').textContent,'Final exam: Mar 9, 2027');
  assert(!row.querySelector('.class-final').classList.contains('is-today'));
  page.context.updateActivity(new Date('2027-03-10T17:45:00+07:00'));
  assert.equal(row.querySelector('.class-empty').textContent,'No active classes');
  assert.equal(page.document.getElementById('now-activity').textContent,'Teaching');
});
test('future classes are identified as upcoming without appearing as the current class',async()=>{
  const page=createPage(routineWithClasses());await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-09-28T17:45:00+07:00'));
  const row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('h4').textContent,'Term A class');
  assert.equal(row.querySelector('.class-upcoming').textContent,'Upcoming');
  assert.equal(page.document.getElementById('now-activity').textContent,'Teaching');
});
test('current and upcoming teaching labels select classes on the correct teaching days',async()=>{
  const data=routineWithClasses();
  const teacher=data.sections.flatMap(section=>section.items).find(item=>item.id==='activity-teaching');
  teacher.classes=[
    {name:'Monday class',startDate:'2026-10-01',finalExamDate:'2026-12-31',days:['monday']},
    {name:'Tuesday class',startDate:'2026-10-01',finalExamDate:'2026-12-31',days:['tuesday']}
  ];
  const page=createPage(data);await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-07T17:45:00+07:00'));
  assert.equal(page.document.getElementById('now-activity').textContent,'Teaching · Monday class');
  page.context.updateActivity(new Date('2026-12-08T17:00:00+07:00'));
  assert.equal(page.document.getElementById('next-activity').textContent,'Teaching · Tuesday class');
  page.context.updateActivity(new Date('2026-12-12T09:30:00+07:00'));
  assert.equal(page.document.getElementById('now-activity').textContent,'Teaching · Weekend class');
});
test('class validation rejects invalid calendar dates, reversed terms, and mismatched teaching days',()=>{
  for(const change of [
    course=>course.startDate='2026-02-30',course=>course.finalExamDate='2026-09-30',
    course=>course.days=['friday'],course=>course.name=''
  ]) {
    const data=routineWithClasses();
    change(data.sections.flatMap(section=>section.items).find(item=>item.id==='activity-teaching').classes[0]);
    assert.throws(()=>sandbox.normalizeRoutine(data));
  }
});
test('a class without a final-exam date stays active and shows the exam as pending',()=>{
  const data=routineWithClasses();
  const course=data.sections.flatMap(section=>section.items).find(item=>item.id==='activity-teaching').classes[0];
  delete course.finalExamDate;
  const normalized=sandbox.normalizeRoutine(data);
  const {context}=createPage();
  assert(context.buildRoutineText(normalized).includes('Final exam: Pending'));
});
test('text downloads include class names, teaching days, term dates, and final exams',()=>{
  const page=createPage();
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routineWithClasses()));
  assert(text.includes('  Class: Term A class\r\n    Days: Monday, Tuesday, Wednesday, Thursday\r\n    Starts: Oct 1, 2026\r\n    Final exam: Dec 8, 2026'));
  assert(text.includes('Class: Weekend class'));
});

test('daily nutrition groups appear on the schedule and in the download',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const details=page.document.getElementById('nutrition-details');
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  for(const group of routine.nutrition) {
    assert(details.textContent.includes(group.title));
    assert(text.includes(group.title.toUpperCase()));
    for(const line of group.items) {
      assert(details.textContent.includes(line));
      assert(text.includes(line));
    }
  }
});
test('the morning shake runs every day and breakfast follows without a duplicate shake note',async()=>{
  const shake=entries.find(item=>item.id==='activity-protein-shake');
  assert.equal(shake.title,'Protein Isolate + Creatine Shake');
  assert(!shake.optional);
  assert.equal(id(state('2026-12-08','07:32').current),'activity-protein-shake');
  assert.equal(state('2026-12-08','08:05').current,null);
  assert.equal(id(state('2026-12-08','08:30').current),'activity-breakfast');
  assert.notEqual(id(state('2026-12-09','07:02').current),'activity-protein-shake');
  assert.equal(id(state('2026-12-09','08:02').current),'activity-wednesday-shake');
  assert.equal(id(state('2026-12-12','07:12').current),'activity-weekend-shake');
  assert.equal(id(state('2026-12-12','07:15').current),'activity-saturday-breakfast');
  assert.equal(id(state('2026-12-13','07:02').current),'activity-saturday-sleep');
  assert.equal(id(state('2026-12-13','07:35').current),'activity-sunday-breakfast');
  assert.match(entries.find(entry=>entry.id==='activity-sunday-breakfast').note,/shake/);
  const page=createPage();await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-08T07:32:00+07:00'));
  assert.equal(page.document.getElementById('now-activity').textContent,'Protein Isolate + Creatine Shake');
  assert(!page.document.getElementById('activity-breakfast').textContent.includes('shake'));
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  assert(text.includes('7:30 AM - 7:35 AM  Protein Isolate + Creatine Shake'));
  assert(!text.includes('Protein shake if needed'));
  assert(text.includes('Every morning · 1 scoop Rule 1 whey protein isolate + 3–5 g Optimum Nutrition creatine monohydrate, in one shake.'));
  assert(text.includes("Extra scoop of whey isolate only on days you didn't eat well"));
  assert(!text.includes('1–2 scoops daily'));
});

test('day controls browse across weeks and years while live activity follows today',async()=>{
  const page=createPage(routineWithClasses());
  const instant='2026-12-08T06:54:00+07:00';
  page.context.Date=class extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
  };
  await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const days=byId('week-days').children;
  assert.equal(days[0].value,'2026-12-07');
  assert.equal(days[1].textContent,'Tue8');
  assert(days[1].classList.contains('is-today'));
  days[6].click();
  assert.equal(byId('now-label').textContent,'Now · Today');
  assert(byId('activity-gym').hidden);
  assert(!byId('activity-sunday-breakfast').hidden);
  byId('next-day').click();
  assert.equal(days[0].value,'2026-12-14');
  assert.equal(days[0].attributes['aria-pressed'],'true');
  assert(!byId('activity-gym').hidden);
  byId('activity-gym').querySelector('button').click();
  assert.equal(byId('workout-day').value,'monday');
  page.context.updateActivity(new Date('2026-12-08T07:32:00+07:00'));
  assert.equal(byId('now-activity').href,'#activity-protein-shake');
  assert(!byId('activity-protein-shake').classList.contains('is-current'));
  assert.equal(byId('schedule-date').textContent,'Monday, December 14');
  page.context.chooseDay('2026-12-31');
  byId('next-day').click();
  assert.equal(byId('schedule-date').textContent,'Friday, January 1, 2027');
  byId('previous-day').click();
  assert.equal(days[3].value,'2026-12-31');
  byId('back-today').click();
  assert.equal(byId('now-label').textContent,'Now');
  assert.equal(byId('schedule-date').textContent,'Tuesday, December 8');
  assert.match(byId('activity-teaching').querySelector('.class-final').textContent,/Today/);
});
test('today hides finished activities behind a Show done toggle; other days show everything',async()=>{
  const {context,document}=createPage(); await context.loadRoutine();
  const byId=id=>document.getElementById(id);
  context.updateActivity(new Date('2026-12-08T15:00:00+07:00'));
  const toggle=byId('toggle-done');
  assert.equal(toggle.hidden,false);
  assert.equal(toggle.textContent,'Show 7 done');
  assert(byId('phase-0').classList.contains('all-done'));
  assert(!byId('phase-1').classList.contains('all-done'));
  assert(!document.querySelector('.timeline').classList.contains('show-done'));
  toggle.click();
  assert.equal(toggle.textContent,'Hide done');
  assert(document.querySelector('.timeline').classList.contains('show-done'));
  assert(!byId('phase-0').classList.contains('all-done'));
  toggle.click();
  byId('next-day').click();
  assert.equal(toggle.hidden,true);
  assert(document.querySelectorAll('.item').every(row=>!row.classList.contains('is-past')));
});
test('the Now card shows an optional snack alongside office without shortening it',async()=>{
  const {context,document}=createPage(); await context.loadRoutine();
  const byId=id=>document.getElementById(id);
  context.updateActivity(new Date('2026-12-08T15:13:00+07:00'));
  assert.equal(byId('now-activity').textContent,'Office');
  assert.equal(byId('now-until').textContent,'2 h 17 min left');
  assert.equal(byId('now-to').textContent,'5:30 PM');
  assert.equal(byId('now-also').hidden,true);
  context.updateActivity(new Date('2026-12-08T15:35:00+07:00'));
  assert.equal(byId('now-activity').textContent,'Office');
  assert.equal(byId('now-also').hidden,false);
  assert.equal(byId('now-also').textContent,'Also now: Snack Time (optional) · until 3:45 PM');
});
// Real places live in the git-ignored places.js; tests use made-up ones.
const testPlaces=[
  {id:'gym',name:'Test Gym',url:'https://www.google.com/maps/dir/?api=1&destination=1,2'},
  {id:'office',name:'Test Office',url:'https://www.google.com/maps/dir/?api=1&destination=3,4'},
  {id:'college',name:'Test College',url:'https://www.google.com/maps/dir/?api=1&destination=5,6'}
];
const withPlaces=()=>({...structuredClone(routine),places:structuredClone(testPlaces)});
test('places link activities to Google Maps directions in rows, the Now card, and the download',async()=>{
  const normalized=sandbox.normalizeRoutine(withPlaces());
  const byItem=id=>normalized.sections.flatMap(section=>section.items).find(item=>item.id===id);
  assert.equal(byItem('activity-gym').place.name,'Test Gym');
  for(const id of ['activity-office','activity-breakfast','activity-lunch','activity-snack']) assert.equal(byItem(id).place.name,'Test Office');
  assert.equal(byItem('activity-teaching').place.name,'Test College');
  assert.equal(byItem('activity-wake').place,undefined);
  const page=createPage(withPlaces());await page.context.loadRoutine();
  const link=page.document.getElementById('activity-gym').querySelector('.place');
  assert.equal(link.textContent,'📍 Test Gym');
  assert.equal(link.href,testPlaces[0].url);
  assert.equal(link.target,'_blank');
  const nowPlace=page.document.getElementById('now-place');
  page.context.updateActivity(new Date('2026-12-08T08:35:00+07:00'));
  assert.equal(nowPlace.hidden,false);
  assert.equal(nowPlace.textContent,'📍 Test Office');
  page.context.updateActivity(new Date('2026-12-08T06:05:00+07:00'));
  assert.equal(nowPlace.hidden,true);
  assert(page.context.buildRoutineText(normalized).includes('  Place: Test Gym (https://www.google.com/maps/dir/'));
});
test('without places.js the schedule loads with no place tags',async()=>{
  const page=createPage();await page.context.loadRoutine();
  assert.equal(page.document.querySelectorAll('.place').length,0);
  page.context.updateActivity(new Date('2026-12-08T08:35:00+07:00'));
  assert.equal(page.document.getElementById('now-place').hidden,true);
});
test('places must be valid, and unknown place IDs show no tag',()=>{
  const unknown=withPlaces();unknown.sections[0].items[0].place='nowhere';
  assert.equal(sandbox.normalizeRoutine(unknown).sections[0].items[0].place,undefined);
  const badId=withPlaces();badId.sections[0].items[0].place='Not An ID';
  assert.throws(()=>sandbox.normalizeRoutine(badId),/place IDs/);
  const insecure=withPlaces();insecure.places[0].url='http://example.com';
  assert.throws(()=>sandbox.normalizeRoutine(insecure),/https link/);
  const duplicate=withPlaces();duplicate.places.push({...duplicate.places[0]});
  assert.throws(()=>sandbox.normalizeRoutine(duplicate),/unique/);
});
test('locations stay out of tracked files: places.js is git-ignored and the routine holds only IDs',()=>{
  const root=path.join(__dirname,'..');
  assert.match(fs.readFileSync(path.join(root,'.gitignore'),'utf8'),/^places\.js$/m);
  assert.equal(routine.places,undefined);
  for(const file of ['schedule.json','index.html','places.example.js']) assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/destination=-?\d/);
});
test('the evening runs screens off, packing, and shower straight into sleep',()=>{
  for(const day of ['2026-12-08','2026-12-09']){
    assert.equal(id(state(day,'20:45').current),'activity-shutdown');
    assert.equal(id(state(day,'20:55').current),'activity-prepare');
    assert.equal(id(state(day,'21:15').current),'activity-care');
    assert.equal(id(state(day,'21:30').current),'activity-sleep');
  }
  assert.equal(state('2026-12-08','20:15').current,null);
  assert.equal(state('2026-12-09','20:15').current,null);
  assert.equal(id(state('2026-12-12','16:45').current),'activity-monday-prep');
  assert.equal(state('2026-12-12','17:00').current,null);
  assert.equal(id(state('2026-12-12','17:00').next),'activity-dinner');
  assert(!entries.some(entry=>/cook|batch/i.test(entry.title)||/cook rice|boil eggs|prep chicken/i.test(entry.note||'')));
});
test('the weekend teaching row hides on Sundays before IELTS starts and shows once it runs',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const row=page.document.getElementById('activity-weekend-teaching');
  page.context.updateActivity(new Date('2026-12-13T10:00:00+07:00'));
  assert.equal(row.hidden,true);
  page.context.chooseDay('2026-12-19');
  assert.equal(row.hidden,false);
  page.context.chooseDay('2027-01-17');
  assert.equal(row.hidden,false);
  page.context.chooseDay('2027-01-10');
  assert.equal(row.hidden,true);
});
test('Friday evening runs 30 minutes later into a 10 PM bedtime and a 7:00 Saturday alarm',()=>{
  assert.equal(id(state('2026-12-11','21:15').current),'activity-friday-shutdown');
  assert.equal(id(state('2026-12-11','21:25').current),'activity-friday-prepare');
  assert.equal(id(state('2026-12-11','21:45').current),'activity-friday-care');
  assert.equal(id(state('2026-12-11','22:00').current),'activity-weekend-sleep');
  assert.equal(state('2026-12-11','20:50').current,null);
  assert.equal(id(state('2026-12-12','20:50').current),'activity-shutdown');
  assert.equal(id(state('2026-12-12','07:30').current),'activity-saturday-breakfast');
  assert.equal(state('2026-12-12','08:10').current,null);
  assert.equal(id(state('2026-12-12','08:20').current),'activity-saturday-shower');
});
