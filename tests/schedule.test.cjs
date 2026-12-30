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

// Any week is one link away: #workout/activity-gym/<date>.
function openWorkoutDate(page,iso){page.window.location.hash=`#workout/activity-gym/${iso}`;page.context.followWorkoutRoute();}
function pressedWorkoutDay(page){return page.document.getElementById('workout-days').children.find(button=>button.attributes['aria-pressed']==='true')?.value;}
function chooseWorkoutDay(page,day){page.document.getElementById('workout-days').children.find(button=>button.value===day).click();}
function shownWorkoutDate(page){return vm.runInContext('workoutDate',page.context);}
test('every schedule row has a unique ID and valid explicit timing', () => {
  assert.equal(entries.length,37);
  assert.equal(new Set(entries.map(entry=>entry.id)).size,37);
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
  assert.equal(state('2026-12-12','16:30').current,null);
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
  assert.equal(id(state('2026-12-19','09:00').current),'activity-saturday-teaching-1');
  assert.equal(state('2026-12-19','10:20').current,null);
  assert.equal(id(state('2026-12-19','10:20').next),'activity-saturday-teaching-2');
  assert.equal(id(state('2026-12-19','10:40').current),'activity-saturday-teaching-2');
  assert.equal(id(state('2027-01-17','09:00').current),'activity-sunday-teaching');
  for (const day of ['2026-12-19','2027-01-17']) assert.equal(id(state(day,'12:00').current),'activity-weekend-lunch');
  // Both Saturday classes end with the 14 March 2027 final exam.
  assert.equal(state('2027-03-20','09:00').current,null);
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
  close() { this.open=false; }
}
function createPage(data=routine, status=200) {
  const root=new Element(), errors=[];
  for (const id of ['agenda-page','daily-check','daily-food','daily-screens','daily-weight-form','daily-weight','weight-help','weight-dialog','daily-status','holiday-day','workout-page','workout-back','toggle-done','nutrition','nutrition-toggle','nutrition-details','food-dialog','food-title','food-note','food-list','previous-week','next-week','week-number','back-today','day-picker','schedule-date','week-days','maid-day','now','now-label','now-also','now-place','now-activity','next-activity','now-icon','now-time','now-until','now-track','now-from','now-to','next-icon','next-time','download-schedule','workout-days','workout-title','workout-muscle','workout-exercises','workout-empty','workout-head','workout-table','workout-total',...html.matchAll(/<symbol id="([^"]+)"/g)].map(value=>typeof value==='string'?value:value[1])) {
    const element=new Element();element.id=id;root.appendChild(element);
  }
  for(const name of ['now-zone','timeline',]) {const element=new Element();element.className=name;root.appendChild(element);}
  const document={body:root,hidden:false,documentElement:{scrollHeight:3000},querySelector:s=>root.querySelector(s),querySelectorAll:s=>root.querySelectorAll(s),getElementById:id=>root.querySelector(`#${id}`),createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text}),createDocumentFragment:()=>new Element('#fragment'),addEventListener(){}};
  root.querySelector('#workout-page').hidden=true;
  for (const id of ['workout-plan-status','workout-notes','workout-log','workout-log-status','workout-log-tools','workout-log-note']) {
    const element=new Element();element.id=id;root.appendChild(element);
  }
  for (const id of ['workout-week-text','workout-report','week-text-report','week-text-filter','week-text-title','week-text-training','week-text-dialog','week-text-range','week-text-output','week-text-previous','week-text-next','week-text-copy','week-text-download','week-text-full','week-text-status','students-dialog','students-title','students-head','students-rows','students-empty','students-summary','students-tools','students-save-status','exercise-dialog','exercise-title','exercise-detail-image','exercise-detail-still','exercise-position','exercise-detail-stats','exercise-detail-tip']) {
    const element=new Element();element.id=id;root.appendChild(element);
  }
  const window={scrollY:0,innerHeight:800,location:{hash:''},listeners:{},addEventListener(name,listener){this.listeners[name]=listener;},requestAnimationFrame(){},scrollTo(x,y){this.scrollY=y;}};
  window.history={replaceState(_state,_title,hash){window.location.hash=hash;}};
  const context={document,window,Intl,Date,setInterval(){},fetch:async()=>({ok:status===200,status,json:async()=>data}),console:{error:(...args)=>errors.push(args)}};
  vm.createContext(context);
  vm.runInContext(routineScript.replace(/loadRoutine\(\);\s*$/, ''),context);
  return {context,document,window,errors};
}

test('JSON loader renders all rows, sections, colored icons, and time periods', async () => {
  const {context,document,errors}=createPage();
  await context.loadRoutine();
  assert.equal(errors.length,0);
  assert.equal(document.querySelectorAll('.timeline .item').length,37);
  assert.equal(document.querySelectorAll('.timeline .phase').length,5);
  context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(document.getElementById('activity-gym').querySelector('time').textContent,'6:30–7:30 AM');
  assert.equal(document.getElementById('activity-gym').querySelector('.time-period').textContent,'AM');
  assert.equal(document.getElementById('activity-gym').querySelector('use').attributes.href,'#icon-squat');
  assert.equal(document.getElementById('activity-wake').querySelector('img').attributes.src,'icons/wake-bed.gif');
  assert.equal(document.getElementById('activity-weekend-wake').querySelector('img').attributes.src,'icons/wake-bed.gif');
  const wakeStill=document.getElementById('activity-wake').querySelector('source');
  assert.equal(wakeStill.attributes.media,'(prefers-reduced-motion: reduce)');
  assert.equal(wakeStill.attributes.srcset,'icons/wake-bed.png');
  assert(document.getElementById('icon-wake'));
  assert.equal(document.querySelector('.timeline').attributes['aria-busy'],'false');
});
test('requested activity artwork uses static PNGs in weekday and weekend rows and live cards',async()=>{
  const page=createPage(); await page.context.loadRoutine();
  const assets={
    'Americano':'americano.png', 'Americano + Banana':'americano.png',
    'Protein Isolate + Creatine Shake':'black-shaker.png',
    'Breakfast':'breakfast-meal.png',
    'Muay Lao class':'muay-lao.png',
    'Office':'office-avatar.png', 'Lunch':'lunch-meal.png',
    'Snack Time':'almonds-snack.png', 'Teaching':'teaching-avatar.png',
    'Dinner':'dinner-meal.png', 'Sleep':'sleep-avatar.png'
  };
  for(const item of routine.sections.flatMap(section=>section.items)){
    if(!assets[item.title]) continue;
    const row=page.document.getElementById(item.id);
    assert.equal(row.querySelector('img').attributes.src,`icons/${assets[item.title]}`,item.id);
    assert.equal(row.querySelector('picture').querySelector('source'),null,'Default static artwork does not need an animation fallback');
  }
  page.context.updateActivity(new Date('2026-12-08T07:31:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/black-shaker.png');
  assert.equal(page.document.getElementById('next-icon').querySelector('img').attributes.src,'icons/shower-water.gif');
  page.context.updateActivity(new Date('2026-12-08T12:15:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/lunch-meal.png');
  page.context.updateActivity(new Date('2026-12-08T19:30:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/dinner-meal.png');
  page.context.updateActivity(new Date('2026-12-08T22:00:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/sleep-avatar.png');
  page.context.updateActivity(new Date('2026-12-09T06:25:00+07:00'));
  assert.equal(page.document.getElementById('next-icon').querySelector('img').attributes.src,'icons/muay-lao.png');
  page.context.updateActivity(new Date('2026-12-09T07:00:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/muay-lao.png');
  page.context.updateActivity(new Date('2026-12-12T15:00:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/muay-lao.png');
});

test('Kingdom wake art stays separate from the original reduced-motion fallback',async()=>{
  const {context,document}=createPage(); await context.loadRoutine();
  for(const id of ['activity-wake','activity-weekend-wake']) {
    const row=document.getElementById(id);
    const original=row.querySelector('.activity-art--default');
    const kingdom=row.querySelector('.activity-art--kingdom');
    assert.equal(original.querySelector('img').attributes.src,'icons/wake-bed.gif');
    assert.equal(original.querySelector('source').attributes.srcset,'icons/wake-bed.png');
    assert.equal(kingdom.querySelector('img').attributes.src,'icons/kingdom/wake-up.png');
    assert.equal(kingdom.querySelector('source'),null);
  }
  context.updateActivity(new Date('2026-12-08T06:00:00+07:00'));
  assert.equal(document.getElementById('now-icon').querySelector('.activity-art--kingdom img').attributes.src,'icons/kingdom/wake-up.png');
});

test('Lock In avatars are available on schedule rows and live cards without replacing default art',async()=>{
  const {context,document}=createPage(); await context.loadRoutine();
  const assets={free:'free-time',wake:'wake-up',book:'teaching'};
  for(const item of routine.sections.flatMap(section=>section.items)){
    if(!assets[item.icon]) continue;
    const row=document.getElementById(item.id);
    const src=`icons/lock-in/${assets[item.icon]}.png`;
    assert.equal(row.querySelector('.activity-art--lock-in img').attributes.src,src,item.id);
    assert(row.querySelector('.activity-art--default img'),item.id);
    assert(row.querySelector('.activity-art--kingdom img'),item.id);
    assert(fs.existsSync(src),src);
  }
  const gym=document.getElementById('activity-gym');
  assert.equal(gym.querySelector('.activity-art--lock-in').attributes.src,'icons/lock-in/gym.png');
  assert(gym.querySelector('use'));
  assert(fs.existsSync('icons/lock-in/gym.png'));
  for(const item of routine.sections.flatMap(section=>section.items)){
    const row=document.getElementById(item.id);
    if(item.icon==='briefcase'){
      assert.equal(row.querySelector('.activity-art--default img').attributes.src,'icons/office-avatar.png');
      assert.equal(row.querySelector('.activity-art--kingdom img').attributes.src,'icons/kingdom/office.png');
      const lockIn=row.querySelector('.activity-art--lock-in');
      assert.equal(lockIn.querySelector('img').attributes.src,'icons/lock-in/office.gif');
      assert.equal(lockIn.querySelector('source').attributes.media,'(prefers-reduced-motion: reduce)');
      assert.equal(lockIn.querySelector('source').attributes.srcset,'icons/office-avatar.png');
      assert(fs.existsSync('icons/lock-in/office.gif'));
    }
    const evening={'screens-off':'screens-off',bag:'prepare-tomorrow',finish:'finish-class'}[item.icon];
    if(evening){
      const src=`icons/lock-in/${evening}.png`;
      assert.equal(row.querySelector('.activity-art--lock-in').attributes.src,src,item.id);
      assert(row.querySelector('use'),item.id);
      assert(fs.existsSync(src),src);
    }
  }
  context.updateActivity(new Date('2026-12-08T06:00:00+07:00'));
  assert.equal(document.getElementById('now-icon').querySelector('.activity-art--lock-in img').attributes.src,'icons/lock-in/wake-up.png');
  context.updateActivity(new Date('2026-12-08T06:54:00+07:00'));
  assert.equal(document.getElementById('now-icon').querySelector('.activity-art--lock-in').attributes.src,'icons/lock-in/gym.png');
  context.updateActivity(new Date('2026-12-08T20:46:00+07:00'));
  assert.equal(document.getElementById('now-icon').querySelector('.activity-art--lock-in').attributes.src,'icons/lock-in/prepare-tomorrow.png');
  assert.equal(document.getElementById('next-icon').querySelector('.activity-art--lock-in').attributes.src,'icons/lock-in/screens-off.png');
});

test('shower entries use the native-size water animation and a reduced-motion still',async()=>{
  const page=createPage(); await page.context.loadRoutine();
  for(const item of routine.sections.flatMap(section=>section.items).filter(item=>['shower','care'].includes(item.icon))){
    const row=page.document.getElementById(item.id);
    const image=row.querySelector('img');
    assert.equal(image.attributes.src,'icons/shower-water.gif');
    assert.equal(image.attributes.width,'48');
    assert.equal(image.attributes.height,'48');
    const still=row.querySelector('source');
    assert.equal(still.attributes.media,'(prefers-reduced-motion: reduce)');
    assert.equal(still.attributes.srcset,'icons/shower-water.png');
  }
  page.context.updateActivity(new Date('2026-12-08T07:35:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/shower-water.gif');
  page.context.updateActivity(new Date('2026-12-08T08:30:00+07:00'));
  assert.equal(page.document.getElementById('now-icon').querySelector('img').attributes.src,'icons/breakfast-meal.png');
});

test('card, activity links, and current markers stay in sync', async () => {
  const {context,document}=createPage(); await context.loadRoutine();
  const update=(day,time)=>context.updateActivity(new Date(`${day}T${time}:00+07:00`));
  update('2026-12-08','06:00');
  assert.equal(document.getElementById('now-icon').querySelector('img').attributes.src,'icons/wake-bed.gif');
  update('2026-12-08','05:59');
  assert.equal(document.getElementById('next-icon').querySelector('img').attributes.src,'icons/wake-bed.gif');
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
  assert.equal(document.getElementById('now-icon').querySelector('img').attributes.src,'icons/free-time.png');
  assert.equal(document.getElementById('now-icon').querySelector('source'),null);
  assert.equal(document.getElementById('next-activity').href,'#activity-dinner');
  assert(document.querySelectorAll('.item').every(row=>!row.classList.contains('is-current')));
  update('2026-12-13','23:59');
  assert.equal(document.getElementById('now-activity').textContent,'Sleep');
  assert.equal(document.getElementById('now-icon').querySelector('img').attributes.src,'icons/sleep-avatar.png');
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
  assert.equal(document.querySelectorAll('.item').length,38);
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
    assert.equal(page.document.querySelectorAll('.timeline .item').length,37);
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
  assert.equal(page.document.querySelectorAll('.timeline .item').length,37);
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
    assert.equal(page.document.getElementById('week-text-dialog').open,true);
    page.document.getElementById('week-text-full').click();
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
  assert.deepEqual(daytime.items.map(item=>item.id),['activity-weekend-lunch','activity-muay-lao-saturday','activity-saturday-snack']);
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
  delete gym.workoutPlans;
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
test('View workout opens a full page and changing day updates its exercises',async()=>{
  const page=createPage(routineWithWorkouts());await page.context.loadRoutine();
  const row=page.document.getElementById('activity-gym');
  row.querySelector('.workout-overview').click();
  assert.equal(page.document.getElementById('workout-page').hidden,false);
  assert.equal(page.document.getElementById('agenda-page').hidden,true);
  const day=page.document.getElementById('workout-days');
  assert.deepEqual(day.children.map(option=>option.value),['monday','tuesday','thursday','friday']);
  chooseWorkoutDay(page,'thursday');
  assert.equal(page.document.getElementById('workout-title').textContent,'Thursday workout');
  assert.equal(page.document.getElementById('workout-muscle').textContent,'thursday muscle group');
  // Plain-name exercises keep the number, image slot, and exercise name in order.
  assert.deepEqual(page.document.getElementById('workout-head').children[0].children.map(cell=>cell.textContent),['#','Image','Exercise']);
  assert.deepEqual(page.document.getElementById('workout-exercises').children.map(row=>row.children.map(cell=>cell.textContent)),[
    ['1','','thursday exercise one — 3 x 8'],['2','','thursday exercise two — 3 x 10']
  ]);
  assert.equal(page.document.getElementById('workout-total').textContent,'2 exercises');
  assert.equal(page.document.getElementById('workout-table').hidden,false);
  assert.equal(page.document.getElementById('workout-empty').hidden,true);
  assert.equal(page.window.location.hash,`#workout/activity-gym/${shownWorkoutDate(page)}`);
  assert.equal(new Date(shownWorkoutDate(page)).getUTCDay(),4);
});

test('workout routes support direct links, browser navigation, and return to the schedule',async()=>{
  const page=createPage();
  // These expectations describe the reference routine, before dated weekly plans.
  page.window.location.hash='#workout/activity-gym/2026-12-11';
  await page.context.loadRoutine();
  assert.equal(page.document.getElementById('workout-page').hidden,false);
  assert.equal(pressedWorkoutDay(page),'friday');
  assert.equal(page.document.getElementById('workout-title').textContent,'Friday workout');
  const hang=page.document.getElementById('workout-exercises').children[6].querySelector('img');
  assert.equal(hang.attributes.src,'icons/dead-hang.png');
  const hangRow=page.document.getElementById('workout-exercises').children[6];
  assert.deepEqual(hangRow.children.slice(0,3).map(cell=>cell.className),['num','illustration','name']);
  hangRow.querySelector('button').click();
  assert.equal(page.document.getElementById('exercise-dialog').open,true);
  assert.equal(page.document.getElementById('exercise-title').textContent,'Neutral-Grip Dead Hang');
  assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,'icons/dead-hang.png');
  assert.equal(page.document.getElementById('exercise-position').textContent,'Exercise 7 of 7');
  assert.equal(page.document.getElementById('exercise-detail-stats').textContent,'LoadBodyweightSets × reps2 × 45 sRest120 s');
  assert.equal(page.document.getElementById('exercise-detail-tip').textContent,'Firm grip; shoulders controlled.');
  page.window.location.hash='';
  page.window.listeners.hashchange();
  assert.equal(page.document.getElementById('workout-page').hidden,true);
  assert.equal(page.document.getElementById('agenda-page').hidden,false);
  const trigger=page.document.getElementById('activity-gym').querySelector('.workout-overview');
  page.document.activeElement=trigger;
  page.window.scrollY=420;
  trigger.click();
  assert.equal(page.window.scrollY,0);
  page.document.getElementById('workout-back').click();
  assert.equal(page.document.getElementById('workout-page').hidden,true);
  assert.equal(page.window.scrollY,420);
  assert.equal(trigger.focused,true);
  // Legacy weekday links resolve within the selected calendar week.
  page.context.chooseDay('2026-12-07');
  page.window.location.hash='#workout/activity-gym/friday';
  page.window.listeners.hashchange();
  assert.equal(shownWorkoutDate(page),'2026-12-11');
  assert.equal(page.document.getElementById('workout-title').textContent,'Friday workout');
  page.window.location.hash='#workout/activity-gym/wednesday';
  page.window.listeners.hashchange();
  assert.equal(page.document.getElementById('workout-page').hidden,true);
});
test('missing workout details remain empty rather than displaying an invented program',async()=>{
  const data=structuredClone(routine);
  data.sections[0].items[2].workouts={monday:{name:'',exercises:[]}};
  delete data.sections[0].items[2].workoutPlans;
  const page=createPage(data);await page.context.loadRoutine();
  page.document.getElementById('activity-gym').querySelector('.workout-overview').click();
  assert.equal(page.document.getElementById('workout-muscle').textContent,'Muscle group not set');
  assert.equal(page.document.getElementById('workout-exercises').children.length,0);
  assert.equal(page.document.getElementById('workout-table').hidden,true);
  assert.equal(page.document.getElementById('workout-empty').hidden,false);
});

test('lat pulldown GIF and reduced-motion still open with the matching exercise details',async()=>{
  const page=createPage();
  page.window.location.hash='#workout/activity-gym/2026-12-11';
  await page.context.loadRoutine();
  const row=page.document.getElementById('workout-exercises').children[0];
  assert.equal(row.querySelector('img').attributes.src,'icons/lat-pulldown.gif');
  const source=row.querySelector('source');
  assert.equal(source.attributes.media,'(prefers-reduced-motion: reduce)');
  assert.equal(source.attributes.srcset,'icons/lat-pulldown.png');
  row.querySelector('button').click();
  assert.equal(page.document.getElementById('exercise-dialog').open,true);
  assert.equal(page.document.getElementById('exercise-title').textContent,'Lat Pulldown');
  assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,'icons/lat-pulldown.gif');
  assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,'icons/lat-pulldown.png');
  assert.equal(page.document.getElementById('exercise-detail-stats').textContent,'LoadSetting 60Sets × reps3 × 10Rest90 s');
  assert.equal(page.document.getElementById('exercise-detail-tip').textContent,"Pull to your upper chest; don't lean back too far.");
  page.document.getElementById('exercise-dialog').close();
  page.document.getElementById('workout-exercises').children[6].querySelector('button').click();
  assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,'icons/dead-hang.png');
  assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,'icons/dead-hang.png');
});
test('Monday illustrations open the matching details, with animations for exercises one, two, three and seven',async()=>{
  const page=createPage();
  page.window.location.hash='#workout/activity-gym/2026-12-07';
  await page.context.loadRoutine();
  const expected=[
    ['EZ-Bar Biceps Curl','ez-bar-biceps-curl.gif','ez-bar-biceps-curl.png'],
    ['Alternating Incline Dumbbell Curl','incline-dumbbell-curl.gif','incline-dumbbell-curl.png'],
    ['Hammer Curl','hammer-curl.gif','hammer-curl.png'],
    ['Wrist Curl','wrist-curl.png'],
    ['Reverse Wrist Curl','reverse-wrist-curl.png'],
    ['Rope Triceps Pushdown','rope-triceps-pushdown.png'],
    ['Overhead Cable Triceps Extension','overhead-cable-triceps-extension.gif','overhead-cable-triceps-extension.png'],
    ["Farmer's Carry",'farmers-carry.png']
  ];
  const exercises=routine.sections.flatMap(section=>section.items).find(item=>item.workouts).workouts.monday.exercises;
  const rows=page.document.getElementById('workout-exercises').children;
  assert.equal(rows.length,8);
  for(let i=0;i<expected.length;i++){
    const [name,file,still]=expected[i], row=rows[i];
    assert.equal(row.querySelector('img').attributes.src,`icons/${file}`);
    if(still){
      assert.equal(row.querySelector('source').attributes.srcset,`icons/${still}`);
      assert.equal(row.querySelector('source').attributes.media,'(prefers-reduced-motion: reduce)');
    }else assert.equal(row.querySelector('source'),null);
    row.querySelector('button').click();
    assert.equal(page.document.getElementById('exercise-dialog').open,true);
    assert.equal(page.document.getElementById('exercise-title').textContent,name);
    assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,`icons/${file}`);
    assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,`icons/${still || file}`);
    assert.equal(page.document.getElementById('exercise-position').textContent,`Exercise ${i+1} of 8`);
    const stats=page.document.getElementById('exercise-detail-stats').textContent;
    for(const field of ['load','sets','rest']) assert(stats.includes(exercises[i][field]));
    assert.equal(page.document.getElementById('exercise-detail-tip').textContent,exercises[i].tip || 'No technique notes added yet.');
    page.document.getElementById('exercise-dialog').close();
  }
});

test('Tuesday illustrations follow the dated exercise order and open matching static details',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2026-12-22';await page.context.loadRoutine();
  const expected=[
    ['Smith Machine Squat','smith-machine-squat.png'],
    ['Romanian Deadlift','romanian-deadlift.png'],
    ['Bulgarian Split Squat','bulgarian-split-squat.png'],
    ['Seated Leg Press','seated-leg-press.png'],
    ['Standing Calf Raise','standing-calf-raise.png'],
    ['Hanging Knee Raise','hanging-knee-raise.png'],
    ['Forearm Plank','forearm-plank.png']
  ];
  const exercises=routine.sections.flatMap(s=>s.items).find(i=>i.workoutPlans).workoutPlans[0].workouts.tuesday.exercises;
  const rows=page.document.getElementById('workout-exercises').children;
  assert.equal(rows.length,7);
  for(let index=0;index<expected.length;index++){
    const [name,file]=expected[index],row=rows[index];
    assert.equal(row.querySelector('.name strong').textContent,name);
    assert.equal(row.querySelector('img').attributes.src,`icons/${file}`);
    assert.equal(row.querySelector('source'),null);
    row.querySelector('button').click();
    assert.equal(page.document.getElementById('exercise-title').textContent,name);
    assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,`icons/${file}`);
    assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,`icons/${file}`);
    assert.equal(page.document.getElementById('exercise-position').textContent,`Exercise ${index+1} of 7`);
    const stats=page.document.getElementById('exercise-detail-stats').textContent;
    for(const key of ['load','sets','rest','transition']) assert(stats.includes(exercises[index][key]));
    page.document.getElementById('exercise-dialog').close();
  }
  openWorkoutDate(page,'2026-12-08');
  const reference=page.document.getElementById('workout-exercises').children;
  assert.equal(reference[3].querySelector('img').attributes.src,'icons/standing-calf-raise.png');
  assert.equal(reference[4].querySelector('img').attributes.src,'icons/seated-leg-press.png');
});

test('Thursday illustrations follow each plan order and open the matching prescriptions',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2026-12-24';await page.context.loadRoutine();
  const files={
    'Barbell Bench Press':'barbell-bench-press.png',
    'Incline Dumbbell Press':'incline-dumbbell-press.gif',
    'Seated Dumbbell Shoulder Press':'seated-dumbbell-shoulder-press.gif',
    'Dumbbell Lateral Raise':'dumbbell-lateral-raise-v4.gif',
    'Pectoral Fly Machine':'pectoral-fly-machine.png',
    'Rope Triceps Pushdown':'rope-triceps-pushdown.png',
    'Push-ups':'push-ups.png'
  };
  const gym=routine.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  for(const [date,exercises] of [['2026-12-24',gym.workoutPlans[0].workouts.thursday.exercises],['2026-12-10',gym.workouts.thursday.exercises]]){
    openWorkoutDate(page,date);
    const rows=page.document.getElementById('workout-exercises').children;
    assert.equal(rows.length,7);
    for(let i=0;i<exercises.length;i++){
      const exercise=exercises[i],src=`icons/${files[exercise.name]}`,row=rows[i];
      const still=src.replace(/\.gif$/,'.png');
      assert.equal(row.querySelector('.name strong').textContent,exercise.name);
      assert.equal(row.querySelector('img').attributes.src,src);
      if(src.endsWith('.gif')){
        assert.equal(row.querySelector('source').attributes.srcset,still);
        assert.equal(row.querySelector('source').attributes.media,'(prefers-reduced-motion: reduce)');
      }else assert.equal(row.querySelector('source'),null);
      row.querySelector('button').click();
      assert.equal(page.document.getElementById('exercise-title').textContent,exercise.name);
      assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,src);
      assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,still);
      assert.equal(page.document.getElementById('exercise-position').textContent,`Exercise ${i+1} of 7`);
      const stats=page.document.getElementById('exercise-detail-stats').textContent;
      for(const key of ['load','sets','rest','transition']) if(exercise[key]) assert(stats.includes(exercise[key]));
      page.document.getElementById('exercise-dialog').close();
    }
  }
});

test('Friday artwork follows the updated leg curl plan and preserves older cable curl sessions',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2027-01-01';await page.context.loadRoutine();
  const files={
    'Lat Pulldown':'lat-pulldown.gif','Neutral-Grip Dead Hang':'dead-hang.png',
    'Seated Cable Row':'seated-cable-row.png',
    'Chest-Supported Dumbbell Row':'chest-supported-dumbbell-row.png',
    'Rear Delt Fly':'rear-delt-fly.png','Incline Hammer Curl':'incline-hammer-curl.png',
    'Cable Biceps Curl':'cable-biceps-curl.png','Leg Curl Machine':'leg-curl-machine.png'
  };
  const gym=routine.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  const plans=[['2027-01-01',gym.workoutPlans.find(p=>p.startDate==='2026-12-28').workouts.friday],['2026-12-25',gym.workoutPlans.find(p=>p.startDate==='2026-12-21').workouts.friday],['2026-12-11',gym.workouts.friday]];
  for(const [date,workout] of plans){
    openWorkoutDate(page,date);
    const rows=page.document.getElementById('workout-exercises').children;
    assert.equal(rows.length,workout.exercises.length);
    for(let i=0;i<workout.exercises.length;i++){
      const exercise=workout.exercises[i],row=rows[i],src=`icons/${files[exercise.name]}`,still=src.replace(/\.gif$/,'.png');
      assert.equal(row.querySelector('.name strong').textContent,exercise.name);
      assert.equal(row.querySelector('img').attributes.src,src);
      row.querySelector('button').click();
      assert.equal(page.document.getElementById('exercise-title').textContent,exercise.name);
      assert.equal(page.document.getElementById('exercise-detail-image').attributes.src,src);
      assert.equal(page.document.getElementById('exercise-detail-still').attributes.srcset,still);
      const stats=page.document.getElementById('exercise-detail-stats').textContent;
      for(const key of ['load','sets','rest','transition']) if(exercise[key]) assert(stats.includes(exercise[key]));
      if(exercise.name==='Leg Curl Machine') assert(!stats.includes('Load'),'No weight was supplied for leg curls');
      page.document.getElementById('exercise-dialog').close();
    }
  }
});

test('the supplied week selects exact dated loads, order, sets and both rest periods',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2026-12-21';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const rows=()=>byId('workout-exercises').children;
  const cell=(index,key)=>rows()[index].querySelector(`.${key} .value`).textContent;
  const pick=iso=>{openWorkoutDate(page,iso);};
  assert.equal(shownWorkoutDate(page),'2026-12-21');
  assert.equal(byId('workout-muscle').textContent,'Arms & Forearms');
  assert(byId('workout-plan-status').textContent.includes('2026-12-21 to 2026-12-27'));
  assert.equal(cell(0,'load'),'10 kg/side');
  assert.equal(rows()[0].querySelector('.change').textContent,'+2.5 kg');
  assert.equal(cell(1,'load'),'10 kg/hand');
  assert.equal(cell(1,'sets'),'3 × 8–10/arm');
  assert.equal(cell(3,'load'),'10 kg/hand');
  assert.equal(cell(7,'rest'),'120 s');
  assert.equal(cell(7,'transition'),'60 s');
  assert(byId('workout-notes').textContent.includes('Warm-up: 5–7 minutes'));
  rows()[0].querySelector('button').click();
  assert(byId('exercise-detail-stats').textContent.includes('Load10 kg/side'));
  assert(byId('exercise-detail-stats').textContent.includes('Before next exercise90 s'));
  byId('exercise-dialog').close();
  pick('2026-12-22');
  assert.equal(cell(0,'load'),'15 kg/side');
  assert.equal(cell(0,'rest'),'120 s');
  assert.equal(rows()[3].querySelector('.name strong').textContent,'Seated Leg Press');
  assert.equal(cell(3,'load'),'Setting 60');
  assert.equal(rows()[4].querySelector('.name strong').textContent,'Standing Calf Raise');
  pick('2026-12-24');
  assert.equal(rows()[0].querySelector('.name strong').textContent,'Barbell Bench Press');
  assert.equal(cell(0,'load'),'65 kg total');
  assert.equal(rows()[0].querySelector('.change').textContent,'+5 kg');
  assert.equal(cell(1,'sets'),'4 × 8');
  assert.equal(cell(6,'sets'),'1 × 53–55');
  assert.equal(cell(6,'rest'),'—');
  assert(byId('workout-notes').textContent.includes('spotter'));
  pick('2026-12-25');
  assert.equal(rows()[2].querySelector('.name strong').textContent,'Chest-Supported Dumbbell Row');
  assert.equal(cell(3,'sets'),'3 × 12 (+2 reps)');
  assert.equal(rows()[4].querySelector('.name strong').textContent,'Cable Biceps Curl');
  assert.equal(cell(4,'load'),'21.25 kg');
  assert.equal(cell(6,'rest'),'90 s');
  page.context.updateActivity(new Date('2026-12-21T06:54:00+07:00'));
  assert.equal(byId('activity-gym').querySelector('.workout-summary').textContent,'Monday · Arms & Forearms');
});

// The routine as it would be if its last plan ended instead of running on.
function withoutOngoingPlan() {
  const data=structuredClone(routine),gym=data.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  gym.workoutPlans=gym.workoutPlans.filter(plan=>plan.endDate);
  return data;
}

test('dated navigation preserves references and never carries a supplied week into a missing week',async()=>{
  const page=createPage(withoutOngoingPlan());page.window.location.hash='#workout/activity-gym/2026-12-21';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const pick=iso=>{openWorkoutDate(page,iso);};
  chooseWorkoutDay(page,'friday');
  assert.equal(shownWorkoutDate(page),'2026-12-25');
  assert.equal(page.window.location.hash,'#workout/activity-gym/2026-12-25');
  pick('2026-12-23');
  assert.equal(byId('workout-table').hidden,true);
  assert.equal(byId('workout-empty').textContent,'No gym session scheduled for this date.');
  pick('2026-12-14');
  assert(byId('workout-plan-status').textContent.includes('Reference routine'));
  assert.equal(byId('workout-exercises').children[0].querySelector('.load .value').textContent,'7.5 kg/side');
  pick('2027-01-04');
  assert.equal(byId('workout-table').hidden,true);
  assert.equal(byId('workout-exercises').children.length,0);
  assert(byId('workout-plan-status').textContent.includes('No weekly plan supplied'));
  pick('2026-02-30');
  assert.equal(shownWorkoutDate(page),'2027-01-04');
  pick('2026-12-21');
  assert.equal(byId('workout-exercises').children[0].querySelector('.load .value').textContent,'10 kg/side');
});

test('Routine 2 continues every week from 4 January with no end date',async()=>{
  const gym=routine.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  const current=gym.workoutPlans.find(p=>p.startDate==='2026-12-28'),ongoing=gym.workoutPlans.at(-1);
  assert.equal(ongoing.startDate,'2027-01-04');assert.equal(ongoing.endDate,undefined);
  assert.deepEqual(ongoing.workouts,current.workouts);
  const page=createPage();page.window.location.hash='#workout/activity-gym/2027-01-04';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  for(const [date,day] of [['2027-01-04','monday'],['2027-01-05','tuesday'],['2027-01-07','thursday'],['2027-01-08','friday'],['2027-06-14','monday'],['2028-02-29','tuesday']]){
    openWorkoutDate(page,date);
    assert.deepEqual(byId('workout-exercises').children.map(row=>row.querySelector('.name strong').textContent),current.workouts[day].exercises.map(e=>e.name));
    assert(byId('workout-plan-status').textContent.includes('THE OPERATIVE · from 2027-01-04'));
    assert(!byId('workout-notes').textContent.includes('30 December'),'one-week notes are not carried forward');
  }
  // The full download lists the ongoing week once, with logged dates under their day.
  page.window.localStorage={getItem:key=>key==='maxon-workout-log-v1'?JSON.stringify({'2027-01-11':{exercises:{'EZ-Bar Biceps Curl':{load:'11 kg/side'}},note:'Strong'}}):null,setItem(){}};
  await page.context.loadRoutine();
  const text=page.context.buildRoutineText(page.context.normalizeRoutine(routine));
  assert(text.includes('THE OPERATIVE: from 2027-01-04'));
  assert.equal(text.split('Every Monday: Arms & Shoulders').length,2);
  assert(text.includes('      Logged 2027-01-11:\r\n        EZ-Bar Biceps Curl: 11 kg/side\r\n        Note: Strong'));
  assert(!text.includes('undefined'));
});

test('a later plan ends the ongoing one, and a plan cannot start on the same day',()=>{
  const data=structuredClone(routine),gym=data.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  const next=structuredClone(gym.workoutPlans.at(-1));next.startDate='2027-02-01';gym.workoutPlans.push(next);
  const plans=sandbox.normalizeRoutine(data).sections.flatMap(s=>s.items).find(i=>i.workoutPlans).workoutPlans;
  assert.equal(plans.at(-2).endDate,'2027-01-31');assert.equal(plans.at(-1).endDate,undefined);
  next.startDate='2027-01-04';assert.throws(()=>sandbox.normalizeRoutine(data),/overlap/);
});

test('adding another supplied week preserves previous weeks and exports their dates',async()=>{
  const data=withoutOngoingPlan(),gym=data.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
  const next=structuredClone(gym.workoutPlans[0]);next.startDate='2027-01-04';next.endDate='2027-01-10';next.workouts.monday.exercises[0].load='12.5 kg/side';
  gym.workoutPlans.push(next);
  const page=createPage(data);page.window.location.hash='#workout/activity-gym/2026-12-21';await page.context.loadRoutine();
  const load=()=>page.document.getElementById('workout-exercises').children[0].querySelector('.load .value').textContent;
  assert.equal(load(),'10 kg/side');
  openWorkoutDate(page,'2027-01-04');assert.equal(load(),'12.5 kg/side');
  openWorkoutDate(page,'2026-12-21');assert.equal(load(),'10 kg/side');
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(data));
  assert(text.includes('Monday 2026-12-21: Arms & Forearms'));
  assert(text.includes('Monday 2027-01-04: Arms & Forearms'));
  assert(text.includes('Monday 2026-12-28: Arms & Shoulders'));
  assert(text.includes('65 kg total (+5 kg)'));
  assert(text.includes('before next 120 s'));
  assert(text.includes('REFERENCE ROUTINE (undated targets)'));
});

test('dated plans reject overlap, invalid dates, invalid sessions and malformed exercise fields',()=>{
  const check=edit=>{
    const data=structuredClone(routine),gym=data.sections.flatMap(s=>s.items).find(i=>i.workoutPlans);
    edit(gym);assert.throws(()=>sandbox.normalizeRoutine(data));
  };
  check(gym=>gym.workoutPlans.push(structuredClone(gym.workoutPlans[0])));
  check(gym=>gym.workoutPlans[0].startDate='2026-02-30');
  check(gym=>gym.workoutPlans[0].endDate='2026-12-20');
  check(gym=>gym.workoutPlans[0].workouts.funday=gym.workoutPlans[0].workouts.monday);
  check(gym=>gym.workoutPlans[0].workouts.sunday=gym.workoutPlans[0].workouts.monday);
  check(gym=>gym.workoutPlans[0].workouts.monday.exercises[0].load=10);
  check(gym=>gym.workoutPlans[0].workouts.monday.exercises[0].transition=90);
});

test('text export includes muscle groups and exercise numbers in configured order',()=>{
  const page=createPage();
  const normalized=sandbox.normalizeRoutine(routineWithWorkouts());
  const text=page.context.buildRoutineText(normalized);
  assert(text.includes('  Monday: monday muscle group\r\n    1. monday exercise one — 3 x 8\r\n    2. monday exercise two — 3 x 10'));
  const detailed=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  assert(detailed.includes('    1. Incline Dumbbell Press — 18 kg/hand (+2 kg) · 4 × 6–8 · rest 120 s. Bench at about 30°. Lower slowly.'));
  assert(detailed.includes('    7. Push-ups — Bodyweight · 1 × 52–55. Record: 51.'));
});
test('workouts reject unknown weekdays and invalid exercise lists',()=>{
  const invalidDay=routineWithWorkouts();
  invalidDay.sections[0].items[2].workouts.funday={muscleGroup:'Invalid day',exercises:[]};
  assert.throws(()=>sandbox.normalizeRoutine(invalidDay));
  const invalidExercise=routineWithWorkouts();
  for(const bad of ['',{name:''},{name:'Curl',sets:3},{name:'Curl',weight:'8 kg'},null]) {
    invalidExercise.sections[0].items[2].workouts.monday.exercises=[bad];
    assert.throws(()=>sandbox.normalizeRoutine(invalidExercise));
  }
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
  const cells=row=>row.children.map(cell=>cell.textContent);
  assert.deepEqual(page.document.getElementById('workout-head').children[0].children.map(cell=>cell.textContent),['#','Image','Exercise','Load','Sets × reps','Rest']);
  const list=page.document.getElementById('workout-exercises').children;
  assert.deepEqual(cells(list[0]),['1','','EZ-Bar Biceps Curl','7.5 kg/side','3 × 10','90 s']);
  assert.deepEqual(cells(list[7]),['8','',"Farmer's Carry",'20 kg/hand','2 × 45 s','120 s']);
  assert.equal(page.document.getElementById('workout-total').textContent,'8 exercises · 20 working sets');
  // Thursday shows the weight increase as its own badge, the tip under the name, and a dash for a missing rest.
  page.context.openWorkout(gym,new Date('2026-12-10T06:54:00+07:00'));
  const thursday=page.document.getElementById('workout-exercises').children;
  assert.equal(thursday[0].querySelector('.load .change').textContent,'+2 kg');
  assert.equal(thursday[0].querySelector('.name .tip').textContent,'Bench at about 30°. Lower slowly.');
  assert.equal(thursday[6].querySelector('.rest').textContent,'—');
  assert.equal(page.document.getElementById('workout-total').textContent,'7 exercises · 20 working sets');
  page.context.openWorkout(gym,new Date('2026-12-11T06:54:00+07:00'));
  assert.equal(page.document.getElementById('workout-total').textContent,'7 exercises · 18 working sets');
  assert.equal(page.document.getElementById('workout-days').children.length,4);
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
  const maps={flex:'muscles-arms.png',squat:'muscles-legs-core.png',press:'muscles-chest-shoulders.png',pulldown:'muscles-back-biceps.png'};
  for(const [day,session] of Object.entries(gym.workouts)){
    chooseWorkoutDay(page,day);
    const map=page.document.getElementById('workout-muscle').querySelector('img');
    assert.equal(map.attributes.src,'icons/'+maps[session.icon]);
    assert(map.attributes.alt.includes('highlighted in red'));
    assert.equal(page.document.getElementById('workout-muscle').querySelector('use'),null);
    assert(page.document.getElementById('icon-'+session.icon));
  }
});
test('Wednesday has no gym session and the overview skips it',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const gym=sandbox.normalizeRoutine(routine).sections[0].items[2];
  assert.equal(gym.workouts.wednesday,undefined);
  const date=new Date('2026-12-09T07:15:00+07:00');
  page.context.openWorkout(gym,date);
  assert(!page.document.getElementById('workout-days').children.some(item=>item.value==='wednesday'));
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
  items.find(item=>item.id==='activity-sunday-teaching').classes=[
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
test('student editor saves names and marks across reloads and keeps drafts on storage failure',async()=>{
  const data=JSON.parse(JSON.stringify(routine));
  data.students={'Read This 2 (301)':{students:['Student A'],activities:[{title:'Reading',date:'2026-12-21',marks:{'Student A':'80'}}]}};
  const saved=new Map();
  const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const page=createPage(data);page.window.localStorage=storage;await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-21T17:45:00+07:00'));
  const open=()=>page.document.getElementById('activity-teaching').querySelector('.class-students').click();
  const button=label=>page.document.getElementById('students-tools').children.find(child=>child.textContent===label);
  const edit=(field,value)=>{field.value=value;field.listeners.input();};
  open();button('Edit names & scores').click();
  let fields=page.document.getElementById('students-rows').querySelectorAll('input');
  edit(fields[0],'Student A (Nickname)');edit(fields[1],'100');
  button('Save changes').click();
  assert.match(page.document.getElementById('students-save-status').textContent,/Saved/);
  assert.match(page.document.getElementById('students-rows').textContent,/Student A \(Nickname\).*100/);
  await page.context.loadRoutine();page.context.updateActivity(new Date('2026-12-21T17:45:00+07:00'));open();
  assert.match(page.document.getElementById('students-rows').textContent,/Student A \(Nickname\).*100/);
  button('Edit names & scores').click();button('Add student').click();
  fields=page.document.getElementById('students-rows').querySelectorAll('input');
  edit(fields[2],'Student B');edit(fields[3],'90');
  storage.setItem=()=>{throw Error('Storage blocked');};button('Save changes').click();
  assert.match(page.document.getElementById('students-save-status').textContent,/Could not save/);
  assert.equal(page.document.getElementById('students-rows').querySelectorAll('input')[3].value,'90');
  storage.setItem=(key,value)=>saved.set(key,value);button('Save changes').click();
  assert.match(page.document.getElementById('students-rows').textContent,/Student B90/);
  const entry=JSON.parse(saved.get('maxon-student-edits-v1'))['Read This 2 (301)'];
  assert.equal(entry.activities[0].marks['Student A (Nickname)'],'100');
  assert.equal(entry.activities[0].marks['Student B'],'90');
  assert.equal(entry.activities[0].marks['Student A'],undefined);
  button('Edit names & scores').click();
  fields=page.document.getElementById('students-rows').querySelectorAll('input');edit(fields[0],'Student B');
  button('Save changes').click();assert.match(page.document.getElementById('students-save-status').textContent,/different/);
  button('Cancel').click();assert.match(page.document.getElementById('students-rows').textContent,/Student A \(Nickname\)/);
  button('Edit names & scores').click();
  const activityInputs=page.document.getElementById('students-tools').querySelectorAll('input');
  edit(activityInputs[0],'New quiz');edit(activityInputs[1],'2026-12-28');button('Add activity').click();
  fields=page.document.getElementById('students-rows').querySelectorAll('input');edit(fields[2],'95');
  button('Save changes').click();
  const quiz=JSON.parse(saved.get('maxon-student-edits-v1'))['Read This 2 (301)'].activities[1];
  assert.equal(quiz.title,'New quiz');assert.equal(quiz.date,'2026-12-28');assert.equal(quiz.marks['Student A (Nickname)'],'95');
});

test('room 301 shows The Missing Money only on its assigned date',async()=>{
  const page=createPage(routine);await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-21T17:45:00+07:00'));
  let row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('.class-room').textContent,'Room 301');
  assert.equal(row.querySelector('.class-lesson').textContent,'Activity: The Missing Money');
  page.context.updateActivity(new Date('2026-12-28T17:45:00+07:00'));
  row=page.document.getElementById('activity-teaching');
  assert.equal(row.querySelector('.class-lesson'),null);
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
  page.context.updateActivity(new Date('2026-12-13T09:30:00+07:00'));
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
  assert.equal(byId('week-number').textContent,'Week 50');
  byId('next-week').click();
  assert.equal(byId('schedule-date').textContent,'Sunday, December 20');
  assert.equal(byId('week-number').textContent,'Week 51');
  days[0].click();
  assert.equal(days[0].value,'2026-12-14');
  assert.equal(days[0].attributes['aria-pressed'],'true');
  assert(!byId('activity-gym').hidden);
  byId('activity-gym').querySelector('button').click();
  assert.equal(pressedWorkoutDay(page),'monday');
  page.context.updateActivity(new Date('2026-12-08T07:32:00+07:00'));
  assert.equal(byId('now-activity').href,'#activity-protein-shake');
  assert(!byId('activity-protein-shake').classList.contains('is-current'));
  assert.equal(byId('schedule-date').textContent,'Monday, December 14');
  page.context.chooseDay('2026-12-31');
  assert.equal(byId('week-number').textContent,'Week 53');
  byId('next-week').click();
  assert.equal(byId('schedule-date').textContent,'Thursday, January 7, 2027');
  assert.equal(byId('week-number').textContent,'Week 1');
  byId('previous-week').click();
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
  byId('next-week').click();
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
  {id:'gym',name:'Test Gym'},
  {id:'office',name:'Test Office'},
  {id:'college',name:'Test College'}
];
const withPlaces=()=>({...structuredClone(routine),places:structuredClone(testPlaces)});
test('places show their names in rows, the Now card, and the download, without map links',async()=>{
  const normalized=sandbox.normalizeRoutine(withPlaces());
  const byItem=id=>normalized.sections.flatMap(section=>section.items).find(item=>item.id===id);
  assert.equal(byItem('activity-gym').place.name,'Test Gym');
  for(const id of ['activity-office','activity-breakfast','activity-lunch','activity-snack']) assert.equal(byItem(id).place.name,'Test Office');
  assert.equal(byItem('activity-teaching').place.name,'Test College');
  assert.equal(byItem('activity-wake').place,undefined);
  const page=createPage(withPlaces());await page.context.loadRoutine();
  const tag=page.document.getElementById('activity-gym').querySelector('.place');
  assert.equal(tag.textContent,'📍 Test Gym');
  assert.equal(tag.tagName,'span');
  assert.equal(tag.href,undefined);
  const nowPlace=page.document.getElementById('now-place');
  page.context.updateActivity(new Date('2026-12-08T08:35:00+07:00'));
  assert.equal(nowPlace.hidden,false);
  assert.equal(nowPlace.textContent,'📍 Test Office');
  page.context.updateActivity(new Date('2026-12-08T06:05:00+07:00'));
  assert.equal(nowPlace.hidden,true);
  assert(page.context.buildRoutineText(normalized).includes('  Place: Test Gym\r\n'));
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
  const unnamed=withPlaces();unnamed.places[0].name=' ';
  assert.throws(()=>sandbox.normalizeRoutine(unnamed),/an id and a name/);
  const duplicate=withPlaces();duplicate.places.push({...duplicate.places[0]});
  assert.throws(()=>sandbox.normalizeRoutine(duplicate),/unique/);
});
test('locations stay out of tracked files: places.js is git-ignored and the routine holds only IDs',()=>{
  const root=path.join(__dirname,'..');
  assert.match(fs.readFileSync(path.join(root,'.gitignore'),'utf8'),/^places\.js$/m);
  assert.equal(routine.places,undefined);
  for(const file of ['schedule.json','index.html','places.example.js']) assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/destination=-?\d/);
});
// Real rosters live in the git-ignored students.js; tests use made-up names.
const testStudents={'Lets Talk 1':['Test Student A','Test Student B']};
test('class rosters show under the matching class card and in the download',async()=>{
  const data={...structuredClone(routine),students:structuredClone(testStudents)};
  const normalized=sandbox.normalizeRoutine(data);
  const teaching=normalized.sections.flatMap(section=>section.items).find(item=>item.id==='activity-teaching');
  assert.deepEqual([...teaching.classes.find(course=>course.name==='Lets Talk 1').students],testStudents['Lets Talk 1']);
  assert.equal(teaching.classes.find(course=>course.name==='Read This 2').students,undefined);
  const page=createPage(data);await page.context.loadRoutine();
  page.context.chooseDay('2026-12-16');
  const button=page.document.getElementById('activity-teaching').querySelector('.class-students');
  assert.equal(button.tagName,'button');
  assert.equal(button.textContent,'👥 Students (2)');
  button.click();
  const dialog=page.document.getElementById('students-dialog');
  assert(dialog.open);
  assert.equal(page.document.getElementById('students-title').textContent,'Lets Talk 1 · Room 410');
  assert.deepEqual(page.document.getElementById('students-rows').querySelectorAll('th').map(cell=>cell.textContent),testStudents['Lets Talk 1']);
  assert.equal(page.document.getElementById('students-empty').hidden,false);
  assert(page.context.buildRoutineText(normalized).includes('    Students:\r\n      1. Test Student A\r\n      2. Test Student B'));
});
test('activities and homework become columns in the class window and the download',async()=>{
  const students={'Lets Talk 1':{students:['Test Student A','Test Student B'],activities:[{title:'Homework 1',date:'2026-12-16',marks:{'Test Student A':'✓'}},{title:'Quiz',marks:{'Test Student B':'8/10'}}]}};
  const data={...structuredClone(routine),students};
  const page=createPage(data);await page.context.loadRoutine();
  page.context.chooseDay('2026-12-16');
  page.document.getElementById('activity-teaching').querySelector('.class-students').click();
  assert.deepEqual(page.document.getElementById('students-head').querySelectorAll('th').map(cell=>cell.textContent),['#','Student','Homework 1Dec 16, 2026','Quiz']);
  assert.deepEqual(page.document.getElementById('students-rows').querySelectorAll('td').map(cell=>cell.textContent),['1','✓','—','2','—','8/10']);
  assert.equal(page.document.getElementById('students-empty').hidden,true);
  assert.equal(page.document.getElementById('students-summary').textContent,'2 students · 2 activities');
  const text=page.context.buildRoutineText(page.context.normalizeRoutine(data));
  assert(text.includes('    Homework 1 (Dec 16, 2026):\r\n      Test Student A: ✓\r\n      Test Student B: —'));
  assert.throws(()=>page.context.normalizeRoutine({...structuredClone(routine),students:{'Lets Talk 1':{students:['A'],activities:[{title:''}]}}}),/Class activities/);
  assert.throws(()=>page.context.normalizeRoutine({...structuredClone(routine),students:{'Lets Talk 1':{students:['A'],activities:[{title:'HW',marks:{B:'✓'}}]}}}),/Class activities/);
});
test('a "Class name (room)" roster shows only in that room',()=>{
  const normalized=sandbox.normalizeRoutine({...structuredClone(routine),students:{'Daily Conversation (410)':['Test Student A']}});
  const saturday=normalized.sections.flatMap(section=>section.items).filter(item=>item.id.startsWith('activity-saturday-teaching-')).flatMap(item=>item.classes);
  assert.deepEqual([...saturday.find(course=>course.room==='410').students],['Test Student A']);
  assert.equal(saturday.find(course=>course.room==='403').students,undefined);
});
test('without students.js no rosters appear, and bad rosters are rejected',async()=>{
  const page=createPage();await page.context.loadRoutine();
  page.context.chooseDay('2026-12-16');
  assert.equal(page.document.querySelectorAll('.class-students').length,0);
  assert.throws(()=>sandbox.normalizeRoutine({...structuredClone(routine),students:{'Lets Talk 1':['']}}),/Student rosters/);
  assert.throws(()=>sandbox.normalizeRoutine({...structuredClone(routine),students:['Test Student A']}),/Student rosters/);
});
test('rosters stay out of tracked files: students.js is git-ignored',()=>{
  const root=path.join(__dirname,'..');
  assert.match(fs.readFileSync(path.join(root,'.gitignore'),'utf8'),/^students\.js$/m);
  assert.equal(routine.students,undefined);
});
// Real books live in the git-ignored books.js and books/ folder; tests use a made-up file.
const testBooks=[{class:'Daily Conversation',room:'410',file:'books/test-book.pdf'}];
test('a class book shows an Open book link only on the matching class and room',async()=>{
  const page=createPage({...structuredClone(routine),books:structuredClone(testBooks)});await page.context.loadRoutine();
  page.context.chooseDay('2026-12-19');
  const link=page.document.getElementById('activity-saturday-teaching-1').querySelector('.class-book');
  assert.equal(link.textContent,'📖 Open book');
  assert.equal(link.href,'books/test-book.pdf');
  assert.equal(link.target,'_blank');
  assert.equal(link.rel,'noopener');
  assert.equal(page.document.getElementById('activity-saturday-teaching-2').querySelector('.class-book'),null);
});
test('without books.js no book links appear, and bad books are rejected',async()=>{
  const page=createPage();await page.context.loadRoutine();
  page.context.chooseDay('2026-12-19');
  assert.equal(page.document.querySelectorAll('.class-book').length,0);
  for (const books of [[{class:'Daily Conversation',file:''}],[{class:'Daily Conversation',file:'https://example.com/book.pdf'}],[{class:'Daily Conversation',file:'/books/book.pdf'}],[{class:'',file:'books/book.pdf'}],{}])
    assert.throws(()=>sandbox.normalizeRoutine({...structuredClone(routine),books}),/Class books/);
});
test('books stay out of tracked files: books.js and books/ are git-ignored and no PDF is tracked',()=>{
  const root=path.join(__dirname,'..');
  const ignore=fs.readFileSync(path.join(root,'.gitignore'),'utf8');
  assert.match(ignore,/^books\.js$/m);
  assert.match(ignore,/^books\/$/m);
  assert.equal(routine.books,undefined);
  const tracked=require('child_process').execFileSync('git',['ls-files'],{cwd:root,encoding:'utf8'});
  assert(!/\.pdf$/im.test(tracked));
});
test('the evening runs packing, screens off, and shower straight into sleep',()=>{
  for(const day of ['2026-12-08','2026-12-09']){
    assert.equal(id(state(day,'20:45').current),'activity-prepare');
    assert.equal(id(state(day,'21:05').current),'activity-shutdown');
    assert.equal(id(state(day,'21:15').current),'activity-care');
    assert.equal(id(state(day,'21:30').current),'activity-sleep');
  }
  assert.equal(state('2026-12-08','20:15').current,null);
  assert.equal(state('2026-12-09','20:15').current,null);
  assert.equal(state('2026-12-12','16:45').current,null);
  // Lessons come ready-made: no review or prep blocks anywhere.
  assert(!entries.some(entry=>/get ready for monday/i.test(entry.title)||/review .*lesson/i.test(entry.note||'')));
  assert.equal(state('2026-12-12','17:00').current,null);
  assert.equal(id(state('2026-12-12','17:00').next),'activity-dinner');
  assert(!entries.some(entry=>/cook|batch/i.test(entry.title)||/cook rice|boil eggs|prep chicken/i.test(entry.note||'')));
});
test('the Sunday teaching row hides before IELTS starts and shows once it runs',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const row=page.document.getElementById('activity-sunday-teaching');
  page.context.updateActivity(new Date('2026-12-13T10:00:00+07:00'));
  assert.equal(row.hidden,true);
  page.context.chooseDay('2027-01-17');
  assert.equal(row.hidden,false);
  page.context.chooseDay('2027-01-10');
  assert.equal(row.hidden,true);
});
test('Saturday teaching shows Daily Conversation in room 410, then room 403',async()=>{
  const page=createPage();await page.context.loadRoutine();
  page.context.updateActivity(new Date('2026-12-19T09:00:00+07:00'));
  for (const [rowId,room] of [['activity-saturday-teaching-1','Room 410'],['activity-saturday-teaching-2','Room 403']]) {
    const row=page.document.getElementById(rowId);
    assert.equal(row.hidden,false);
    assert.equal(row.querySelector('h4').textContent,'Daily Conversation');
    assert.equal(row.querySelector('.class-room').textContent,room);
    assert.equal(row.querySelector('.class-final').textContent,'Final exam: Mar 14, 2027');
  }
});
test('Friday evening runs 30 minutes later into a 10 PM bedtime and a 7:00 Saturday alarm',()=>{
  assert.equal(id(state('2026-12-11','21:15').current),'activity-friday-prepare');
  assert.equal(id(state('2026-12-11','21:35').current),'activity-friday-shutdown');
  assert.equal(id(state('2026-12-11','21:45').current),'activity-friday-care');
  assert.equal(id(state('2026-12-11','22:00').current),'activity-weekend-sleep');
  assert.equal(state('2026-12-11','20:50').current,null);
  assert.equal(id(state('2026-12-12','20:50').current),'activity-prepare');
  assert.equal(id(state('2026-12-12','07:30').current),'activity-saturday-breakfast');
  assert.equal(state('2026-12-12','08:10').current,null);
  assert.equal(id(state('2026-12-12','08:20').current),'activity-saturday-shower');
});

test('workout log starts from targets, saves what was done, and survives reloads and storage failures',async()=>{
  const saved=new Map();
  const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const page=createPage();page.window.localStorage=storage;
  page.window.location.hash='#workout/activity-gym/2026-12-21';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const button=label=>byId('workout-log-tools').children.find(child=>child.textContent===label);
  const edit=(field,value)=>{field.value=value;field.listeners.input();};
  const pick=iso=>{openWorkoutDate(page,iso);};
  assert.equal(byId('workout-log').hidden,false);
  assert.match(byId('workout-log-status').textContent,/Not logged yet\. 0 sessions/);
  assert.equal(button('Download log backup').disabled,true);
  button('Log this session').click();
  const inputs=()=>byId('workout-exercises').querySelectorAll('input');
  assert.equal(inputs().length,8*3);
  assert.equal(inputs()[0].value,'10 kg/side');
  assert.equal(inputs()[1].value,'3 × 8');
  edit(inputs()[1],'8, 8, 7');edit(inputs()[2],'Last rep slow');
  edit(byId('workout-log-note').children[0],'Good session');
  storage.setItem=()=>{throw Error('Storage blocked');};button('Save log').click();
  assert.match(byId('workout-log-status').textContent,/Could not save/);
  assert.equal(inputs()[1].value,'8, 8, 7');
  storage.setItem=(key,value)=>saved.set(key,value);button('Save log').click();
  assert.match(byId('workout-log-status').textContent,/Saved/);
  const first=byId('workout-exercises').children[0].querySelector('.done');
  assert.equal(first.querySelector('.value').textContent,'10 kg/side · 8, 8, 7');
  assert.equal(first.querySelector('.tip').textContent,'Last rep slow');
  assert.equal(byId('workout-log-note').textContent,'Good session');
  const entry=JSON.parse(saved.get('maxon-workout-log-v1'))['2026-12-21'];
  assert.deepEqual(entry.exercises['EZ-Bar Biceps Curl'],{load:'10 kg/side',reps:'8, 8, 7',note:'Last rep slow'});
  assert.equal(entry.note,'Good session');
  // Other dates are untouched, future dates wait, and reference weeks have no log.
  pick('2026-12-22');
  assert.equal(byId('workout-exercises').children[0].querySelector('.done'),null);
  assert.match(byId('workout-log-status').textContent,/1 session logged/);
  pick('2099-12-28');assert.match(byId('workout-log-status').textContent,/You can log it on the day/);assert.equal(button('Log this session').disabled,true);
  pick('2026-12-14');assert.equal(byId('workout-log').hidden,true);
  // Reload: the log is still there and in the text download.
  await page.context.loadRoutine();pick('2026-12-21');
  assert.equal(byId('workout-exercises').children[0].querySelector('.done .value').textContent,'10 kg/side · 8, 8, 7');
  const text=page.context.buildRoutineText(page.context.normalizeRoutine(routine));
  assert(text.includes('      Logged:\r\n        EZ-Bar Biceps Curl: 10 kg/side · 8, 8, 7 · Last rep slow'));
  assert(text.includes('        Note: Good session'));
  // Clearing every field removes the session.
  button('Edit log').click();
  for(const field of inputs()) edit(field,'');
  edit(byId('workout-log-note').children[0],'');
  button('Save log').click();
  assert.match(byId('workout-log-status').textContent,/removed/);
  assert.equal(byId('workout-exercises').children[0].querySelector('.done'),null);
  assert(button('Log this session'));
});
test('rating an exercise marks it done and offers the next increase',async()=>{
  const saved=new Map();
  const page=createPage();
  const storage=page.window.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const instant=Date.parse('2027-02-28T12:00:00Z');
  page.context.Date=class extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } };
  page.window.location.hash='#workout/activity-gym/2027-01-04';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const pick=iso=>{openWorkoutDate(page,iso);};
  const row=index=>byId('workout-exercises').children[index];
  const tap=(index,choice)=>row(index).querySelector('.effort-'+choice).click();
  const pressed=(index,choice)=>row(index).querySelector('.effort-'+choice).attributes['aria-pressed'];
  const load=index=>row(index).querySelector('.load').querySelector('.value').textContent;
  const next=index=>row(index).querySelector('.effort-next').textContent;
  const entries=iso=>JSON.parse(saved.get('maxon-workout-log-v1'))[iso].exercises;
  tap(0,'easy');tap(1,'moderate');tap(2,'done');tap(3,'done');tap(5,'easy');
  assert.deepEqual(entries('2027-01-04')['EZ-Bar Biceps Curl'],{load:'10 kg/side',reps:'3 × 8',effort:'easy'});
  assert.equal(pressed(0,'done'),'true');assert.equal(pressed(0,'easy'),'true');assert.equal(pressed(0,'moderate'),'false');assert.equal(row(0).querySelector('.effort-hard'),null);
  assert.equal(pressed(4,'done'),'false');
  assert.match(byId('workout-log-status').textContent,/^5 of 8 exercises done/);
  assert.equal(next(0),'Next time: time to increase. Try 12.5 kg/side.');
  assert.equal(next(1),"Next time: 10 kg/hand. One more Moderate and it's time to increase.");
  assert.equal(next(2),'Next time: 10 kg/hand');
  pick('2027-01-11');
  // The weight waits for a choice: last weight, three steps and a custom box.
  const panel=index=>row(index).querySelector('.increase');
  const steps=index=>panel(index).querySelector('.increase-steps').children;
  assert.deepEqual([0,1,2,3,4,5].map(load),['10 kg/side','10 kg/hand','10 kg/hand','10 kg/hand','4 kg/hand','32.5 kg']);
  assert.deepEqual([0,1,2,3,4,5].map(index=>!!panel(index)),[true,false,false,false,false,true]);
  assert.match(panel(0).textContent,/Time to increase.*Last time: 10 kg\/side \(Easy\)\. Try 12\.5 kg\/side\./);
  assert.deepEqual([...steps(0)].map(button=>button.textContent),['+1.25 kg','+2.5 kg','+5 kg']);
  steps(0)[1].click();
  assert.equal(load(0),'12.5 kg/side');assert.equal(steps(0)[1].attributes['aria-pressed'],'true');
  assert.equal(row(0).querySelector('.last-load').textContent,'Last: 10 kg/side');
  steps(0)[1].click();assert.equal(load(0),'10 kg/side');
  const custom=(index,value)=>{const area=panel(index).querySelector('.increase-custom').children;area[0].value=value;area[1].click();};
  custom(5,'heavy');assert.match(panel(5).querySelector('.effort-error').textContent,/Enter a weight/);assert.equal(load(5),'32.5 kg');
  custom(5,'34,5');assert.equal(load(5),'34.5 kg');assert.equal(row(5).querySelector('.change').textContent,'+2 kg');
  steps(0)[1].click();
  assert.equal(row(0).querySelector('.change').textContent,'+2.5 kg');
  tap(0,'done');tap(1,'moderate');
  pick('2027-01-18');
  assert.deepEqual([load(0),load(1)],['12.5 kg/side','10 kg/hand']);
  assert.equal(panel(0),null);assert.match(panel(1).textContent,/\(Moderate\)\. Try 12 kg\/hand/);
  assert.equal(row(0).querySelector('.change'),null);
  const week=vm.runInContext("buildWeekText(loadedRoutine,'2027-01-11')",page.context);
  assert(week.includes('12.5 kg/side'));assert(week.includes('· Moderate'));
  // Undo removes the mark and the increase; a second tap on a rating only clears the rating.
  pick('2027-01-04');tap(0,'done');
  assert.equal(entries('2027-01-04')['EZ-Bar Biceps Curl'],undefined);
  tap(5,'easy');assert.equal(pressed(5,'done'),'true');assert.equal(pressed(5,'easy'),'false');
  // A logged weight becomes the new base, and editing the text keeps the rating.
  tap(2,'easy');
  const tool=label=>byId('workout-log-tools').children.find(child=>child.textContent===label);
  tool('Edit log').click();
  const field=byId('workout-exercises').querySelectorAll('input')[2*3];field.value='14';field.listeners.input();
  tool('Save log').click();
  assert.equal(entries('2027-01-04')['Hammer Curl'].effort,'easy');
  pick('2027-01-11');assert.equal(load(2),'14 kg/hand');assert.match(panel(2).textContent,/Try 16 kg/);
  // Dropping to a lighter weight brings the next target down with it.
  pick('2027-01-11');tap(3,'done');tool('Edit log').click();
  const lighter=byId('workout-exercises').querySelectorAll('input')[3*3];lighter.value='8 kg/hand';lighter.listeners.input();
  tool('Save log').click();pick('2027-01-18');assert.equal(load(3),'8 kg/hand');
  // Leg Curl has no load until one is logged; bodyweight targets stay put.
  pick('2027-01-08');tap(4,'easy');tap(6,'easy');
  assert.equal(next(4),'Tap Edit log to add the weight you used.');assert.equal(next(6),'Next time: same target.');
  tool('Edit log').click();
  const curl=byId('workout-exercises').querySelectorAll('input')[4*3];curl.value='30 kg';curl.listeners.input();
  tool('Save log').click();
  pick('2027-01-15');assert.equal(load(4),'30 kg');assert.match(panel(4).textContent,/Try 31\.25 kg/);assert.equal(load(6),'Bodyweight');
  // An unchanged target carries a rating over from the previous supplied plan.
  pick('2026-12-29');tap(1,'easy');pick('2027-01-05');assert.match(panel(1).textContent,/Try 50 kg total/);
  // A failed save says so next to the exercise, and future sessions cannot be marked.
  storage.setItem=()=>{throw Error('Storage blocked');};tap(0,'easy');
  assert.match(row(0).querySelector('.effort-error').textContent,/Could not save/);assert.equal(pressed(0,'done'),'false');
  pick('2027-03-01');assert.equal(row(0).querySelector('.effort-easy').disabled,true);
  assert.match(row(0).querySelector('.effort-title').textContent,/opens Mar 1, 2027/);
  pick('2027-02-22');assert.equal(row(0).querySelector('.effort-easy').disabled,false);
});
test('the fitness report sums up a week from the log',async()=>{
  const session=(names,extra={})=>({exercises:Object.fromEntries(names.map(name=>[name,{load:'10 kg/hand',reps:'3 × 8',...extra}]))});
  const first=session([]);first.exercises={'EZ-Bar Biceps Curl':{load:'10 kg/side',reps:'3 × 8',effort:'easy'}};
  const second=session(['Hammer Curl'],{reps:'2 × 10/arm',effort:'moderate'});
  second.exercises['EZ-Bar Biceps Curl']={load:'12.5 kg/side',reps:'8, 8, 6',effort:'easy',note:'Last set slow'};second.note='Good energy';
  const saved=new Map([['maxon-workout-log-v1',JSON.stringify({'2027-01-04':first,'2027-01-11':second})]]);
  const page=createPage();page.window.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  // Sunday evening: the workout page has moved on to Monday, the report has not.
  const instant=Date.parse('2027-01-17T12:00:00Z');
  page.context.Date=class extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } };
  page.window.location.hash='#workout/activity-gym/2027-01-18';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  byId('workout-report').click();
  const text=byId('week-text-output').value;
  assert.equal(byId('week-text-title').textContent,'Fitness report');assert.equal(byId('week-text-filter').hidden,true);
  assert(text.startsWith('FITNESS REPORT · WEEK 2\r\nJan 11, 2027 – Jan 17, 2027'));
  for(const line of ['Gym sessions logged: 1 of 4','Exercises logged: 2 of 29','Ratings: 1 Easy, 1 Moderate, 0 not rated','Week before: 1 of 4 sessions, 1 of 29 exercises',
    '- Tuesday, Jan 12: Legs & Core (whole session)','- EZ-Bar Biceps Curl (Mon): 10 kg/side to 12.5 kg/side (+2.5 kg)','- EZ-Bar Biceps Curl (Mon): 12.5 kg/side, try 15 kg/side',
    'MONDAY, JAN 11 · Arms & Shoulders · 2 of 8 done','  1. EZ-Bar Biceps Curl: 12.5 kg/side · 8, 8, 6 · Easy','     Note: Last set slow','  Session note: Good energy','CLASSES: 0 of 2 done','- Saturday, Jan 16: Muay Lao class · missed or not marked']) assert(text.includes(line),line+'\n'+text);
  assert.match(text,/- Monday, Jan 11: Alternating Incline Dumbbell Curl, Wrist Curl/);
  // The current week does not call later sessions missed, and closed days are not counted.
  const build=(monday,today)=>vm.runInContext(`buildFitnessReport(loadedRoutine,'${monday}','${today}')`,page.context);
  const running=build('2027-01-18','2027-01-19');
  assert(running.includes('Week in progress'));assert(running.includes('coming up'));assert(running.includes('today, not logged yet'));
  assert(running.includes('- Monday, Jan 18: Arms & Shoulders'));assert(!running.includes('- Thursday, Jan 21'));
  const closed=build('2026-12-28','2027-01-03');
  assert(closed.includes('Gym sessions logged: 0 of 2'));assert(closed.includes('gym closed'));assert(!closed.includes('- Thursday, Dec 31'));
  assert(build('2026-11-30','2027-01-03').includes('No gym plan for this week.'));
  byId('week-text-report').click();
  assert.equal(byId('week-text-title').textContent,'Week as text');assert(byId('week-text-output').value.startsWith('MAXON AGENDA'));
});
test('a Muay Lao class can be marked done from the schedule',async()=>{
  const saved=new Map();
  const page=createPage();const storage=page.window.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const instant=Date.parse('2027-01-06T15:00:00+07:00');
  page.context.Date=class extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } };
  await page.context.loadRoutine();
  const row=page.document.getElementById('activity-muay-lao-wednesday'),button=()=>row.querySelector('.training-done');
  // Hours after class it still waits for its mark, then joins the finished items.
  assert.equal(button().textContent,'Mark done');assert(!row.classList.contains('is-past'));
  storage.setItem=()=>{throw Error('Storage blocked');};button().click();
  assert.match(row.querySelector('.effort-error').textContent,/Could not save/);assert.equal(button().textContent,'Mark done');
  storage.setItem=(key,value)=>saved.set(key,value);button().click();
  assert.equal(button().textContent,'✓ Done');assert.equal(button().attributes['aria-pressed'],'true');assert(row.classList.contains('is-past'));
  const report=()=>vm.runInContext("buildFitnessReport(loadedRoutine,'2027-01-04')",page.context);
  assert(report().includes('CLASSES: 1 of 2 done'));
  assert(report().includes('- Wednesday, Jan 6: Muay Lao class · done'));assert(report().includes('- Saturday, Jan 9: Muay Lao class · coming up'));
  // Other weeks are separate, and a future class waits for its day.
  page.context.chooseDay('2027-01-13');assert.equal(button().textContent,'Mark done');assert.equal(button().disabled,true);
  page.context.chooseDay('2026-12-30');assert.equal(button().disabled,false);
  page.context.chooseDay('2027-01-06');button().click();
  assert.equal(button().textContent,'Mark done');assert(report().includes('CLASSES: 0 of 2 done'));
});
test('the daily check logs food, screens and body weight without counting as a gym session',async()=>{
  const saved=new Map();
  const page=createPage();const storage=page.window.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  const instant=Date.parse('2027-01-16T09:00:00+07:00');
  page.context.Date=class extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } };
  await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  const weigh=value=>{byId('daily-weight').value=value;byId('daily-weight-form').listeners.submit({preventDefault(){}});};
  const stored=()=>JSON.parse(saved.get('maxon-workout-log-v1'));
  assert.equal(byId('daily-check').hidden,false);
  assert(!byId('weight-dialog').open);byId('weight-help').click();assert.equal(byId('weight-dialog').open,true);byId('weight-dialog').close();
  byId('daily-food').click();byId('daily-screens').click();
  assert.equal(byId('daily-food').textContent,'✓ Food on target');assert.equal(byId('daily-screens').attributes['aria-pressed'],'true');
  assert.deepEqual(stored()['2027-01-16'].daily,{food:true});assert.deepEqual(stored()['2027-01-15'].daily,{screens:true});
  weigh('abc');assert.match(byId('daily-status').textContent,/Enter your weight/);
  weigh('79,64');assert.equal(stored()['2027-01-16'].daily.weight,79.6);assert.equal(byId('daily-status').textContent,'Weight saved.');
  page.context.chooseDay('2027-01-09');weigh('80');
  page.context.chooseDay('2027-01-11');assert.equal(byId('daily-check').hidden,false);assert(!byId('daily-weight-form').hidden);byId('daily-food').click();
  page.context.chooseDay('2027-01-17');assert.equal(byId('daily-check').hidden,true);
  const report=vm.runInContext("buildFitnessReport(loadedRoutine,'2027-01-11')",page.context);
  for(const line of ['Body weight: 79.6 kg (−0.4 kg since Jan 9, 2027)','Food on target: 2 of 6 days','Screens off on time: 1 of 5 nights','Gym sessions logged: 0 of 4']) assert(report.includes(line),line+'\n'+report);
  // The gym log for that Monday still starts from its targets, and saving it keeps the check.
  page.window.location.hash='#workout/activity-gym/2027-01-11';page.context.followWorkoutRoute();
  assert.match(byId('workout-log-status').textContent,/^Not logged yet\. 0 sessions/);
  const tool=label=>byId('workout-log-tools').children.find(child=>child.textContent===label);
  assert.equal(tool('Download log backup').disabled,false);
  tool('Log this session').click();tool('Save log').click();
  assert.equal(stored()['2027-01-11'].daily.food,true);assert.equal(stored()['2027-01-11'].exercises['EZ-Bar Biceps Curl'].load,'10 kg/side');
  // Undo, and a failed save changes nothing.
  page.context.chooseDay('2027-01-16');byId('daily-food').click();assert.equal(byId('daily-food').textContent,'Food on target');
  storage.setItem=()=>{throw Error('Storage blocked');};byId('daily-food').click();
  assert.match(byId('daily-status').textContent,/Could not save/);assert.equal(byId('daily-food').attributes['aria-pressed'],'false');
});
test('workout day buttons show one week of training days and stay in it',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2027-01-07';await page.context.loadRoutine();
  const buttons=page.document.getElementById('workout-days').children;
  assert.deepEqual([...buttons].map(button=>button.textContent),['MonJan 4','TueJan 5','ThuJan 7','FriJan 8']);
  assert.equal(pressedWorkoutDay(page),'thursday');assert.equal(buttons[2].attributes['aria-label'],'Thursday, Jan 7');
  for(const [index,date] of [[0,'2027-01-04'],[3,'2027-01-08'],[1,'2027-01-05']]){
    buttons[index].click();assert.equal(shownWorkoutDate(page),date);
    assert.equal(page.window.location.hash,'#workout/activity-gym/'+date);
    assert.deepEqual([...buttons].map(button=>button.attributes['aria-pressed']==='true'),[0,1,2,3].map(i=>i===index));
  }
  // A day without a session presses none, and the buttons follow the week of the link.
  openWorkoutDate(page,'2027-01-13');assert.equal(pressedWorkoutDay(page),undefined);
  assert.equal(page.document.getElementById('workout-days').children[0].textContent,'MonJan 11');
});
test('workout-log.js entries load, and a later "updated" beats an older browser save',async()=>{
  const saved=new Map([['maxon-workout-log-v1',JSON.stringify({'2026-12-21':{savedAt:Date.parse('2026-12-21T12:00:00Z'),exercises:{'Hammer Curl':{reps:'browser'}}}})]]);
  const page=createPage();page.window.localStorage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
  page.window.routineWorkoutLog={
    '2026-12-21':{exercises:{'Hammer Curl':{reps:'file'}}},
    '2026-12-22':{note:'From file',exercises:{'Smith Machine Squat':{load:'15 kg/side',reps:'5, 5, 5, 4'}}}
  };
  page.window.location.hash='#workout/activity-gym/2026-12-21';await page.context.loadRoutine();
  const done=index=>page.document.getElementById('workout-exercises').children[index].querySelector('.done .value').textContent;
  assert.equal(done(2),'browser');
  page.window.routineWorkoutLog['2026-12-21'].updated='2026-12-22';
  page.context.renderWorkoutOverview();
  assert.equal(done(2),'file');
  openWorkoutDate(page,'2026-12-22');
  assert.equal(done(0),'15 kg/side · 5, 5, 5, 4');
  assert.equal(page.document.getElementById('workout-log-note').textContent,'From file');
});

test('week as text shows one Monday-to-Sunday week to copy or download',async()=>{
  const page=createPage(withoutOngoingPlan());
  let blob,link,copied;
  page.context.Blob=Blob;
  page.context.URL={createObjectURL:value=>{blob=value;return 'blob:week'},revokeObjectURL(){}};
  page.window.setTimeout=()=>{};
  page.window.navigator={clipboard:{writeText:async text=>{copied=text;}}};
  const create=page.document.createElement;
  page.document.createElement=tag=>{const element=create(tag);if(tag==='a')link=element;return element};
  await page.context.loadRoutine();
  page.context.chooseDay('2026-12-31');
  const byId=id=>page.document.getElementById(id);
  byId('download-schedule').click();
  assert.equal(byId('week-text-dialog').open,true);
  assert.equal(byId('week-text-range').textContent,'Dec 28, 2026 – Jan 3, 2027');
  const text=byId('week-text-output').value;
  assert(text.startsWith('MAXON AGENDA · WEEK OF DEC 28, 2026 – JAN 3, 2027'));
  const days=text.split('\r\n').filter(line=>/^(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY), /.test(line));
  assert.deepEqual(days,['MONDAY, DEC 28','TUESDAY, DEC 29','WEDNESDAY, DEC 30','THURSDAY, DEC 31','FRIDAY, JAN 1','SATURDAY, JAN 2','SUNDAY, JAN 3']);
  assert(text.includes('6:30–7:30 AM  Gym · Arms & Shoulders'));
  assert(text.includes('    5. Dumbbell Lateral Raise — 4 kg/hand · 3 × 12'));
  assert(text.includes('FRIDAY, JAN 1\r\n'));
  assert(text.slice(text.indexOf('FRIDAY, JAN 1'),text.indexOf('SATURDAY, JAN 2')).includes('Gym closed'));
  assert(!text.includes('Leg Curl Machine'));
  // Without the closure, an exercise with no load still lists its sets.
  const open=vm.runInContext("buildWeekText({...loadedRoutine,sections:loadedRoutine.sections.map(section=>({...section,items:section.items.map(item=>({...item,closedDates:undefined}))}))},'2026-12-28')",page.context);
  assert(open.includes('Leg Curl Machine — 3 × 10'));
  assert(text.includes('Muay Lao class'));
  // Activities run in time order within a day.
  const monday=text.slice(text.indexOf('MONDAY'),text.indexOf('TUESDAY'));
  assert(monday.indexOf('Gym ·')<monday.indexOf('Shower and change'));
  await byId('week-text-copy').listeners.click();
  assert.equal(copied,text);assert.equal(byId('week-text-status').textContent,'Copied.');
  byId('week-text-download').click();
  assert.equal(link.download,'maxon-week-2026-12-28.txt');
  assert.equal(await blob.text(),text);
  byId('week-text-previous').click();
  assert.equal(byId('week-text-range').textContent,'Dec 21, 2026 – Dec 27, 2026');
  assert(byId('week-text-output').value.includes('Gym · Arms & Forearms'));
  byId('week-text-next').click();byId('week-text-next').click();
  assert(byId('week-text-output').value.includes('No plan supplied for this week yet.'));
});

test('the workout page opens its own week as training-only text',async()=>{
  const page=createPage();page.window.location.hash='#workout/activity-gym/2026-12-24';await page.context.loadRoutine();
  const byId=id=>page.document.getElementById(id);
  byId('workout-week-text').click();
  assert.equal(byId('week-text-dialog').open,true);
  assert.equal(byId('week-text-training').checked,true);
  assert.equal(byId('week-text-range').textContent,'Dec 21, 2026 – Dec 27, 2026');
  let text=byId('week-text-output').value;
  assert(text.startsWith('MAXON AGENDA · TRAINING · WEEK OF'));
  assert(text.includes('THURSDAY, DEC 24\r\n6:30–7:30 AM  Gym · Chest & Shoulders\r\n    1. Barbell Bench Press — 65 kg total · 3 × 6'));
  assert(text.includes('WEDNESDAY, DEC 23\r\n7:00–8:00 AM  Muay Lao class'));
  assert(text.includes('SUNDAY, DEC 27\r\nRest day'));
  assert(!text.includes('Breakfast')&&!text.includes('Shower'));
  byId('week-text-training').checked=false;byId('week-text-training').listeners.change();
  text=byId('week-text-output').value;
  assert(text.includes('Breakfast'));assert(!text.includes('TRAINING ·'));
});
test('gym closures over New Year hide the session while Muay Lao keeps its own days', async () => {
  for (const day of ['2026-12-31','2027-01-01']) {
    assert.notEqual(id(state(day,'06:45').current),'activity-gym');
    assert.equal(id(state(day,'06:45').next),'activity-protein-shake');
  }
  assert.equal(id(state('2026-12-29','06:45').current),'activity-gym');
  assert.equal(id(state('2027-01-04','06:45').current),'activity-gym');
  assert.equal(id(state('2026-12-30','07:15').current),'activity-muay-lao-wednesday');
  assert.equal(id(state('2027-01-02','15:15').current),'activity-muay-lao-saturday');
  const bad=structuredClone(routine);bad.sections[0].items[2].closedDates=['2026-02-30'];
  assert.throws(()=>sandbox.normalizeRoutine(bad));
  const page=createPage();page.window.location.hash='#workout/activity-gym/2026-12-31';await page.context.loadRoutine();
  assert.match(page.document.getElementById('workout-plan-status').textContent,/^Gym closed on this date\. THE OPERATIVE/);
  page.context.chooseDay('2026-12-31');
  assert.equal(page.document.getElementById('activity-gym').hidden,true);
  page.context.chooseDay('2027-01-04');
  assert.equal(page.document.getElementById('activity-gym').hidden,false);
  const text=vm.runInContext("buildWeekText(loadedRoutine,'2026-12-28',true)",page.context);
  assert.equal(text.split('Gym closed').length,3);
});
test('college closure over New Year hides teaching from Dec 31 until Jan 4', () => {
  assert.equal(state('2026-12-31','18:00').current,null);
  assert.equal(state('2026-12-31','19:10').current,null);
  assert.equal(id(state('2026-12-31','18:00').next),'activity-dinner');
  for (const time of ['09:30','11:00']) assert.equal(state('2027-01-02',time).current,null);
  assert.equal(state('2027-01-03','09:30').current?.id==='activity-sunday-teaching',false);
  assert.equal(id(state('2026-12-30','18:00').current),'activity-teaching');
  assert.equal(id(state('2027-01-04','18:00').current),'activity-teaching');
  assert.equal(id(state('2027-01-09','09:30').current),'activity-saturday-teaching-1');
});
test('maid days show under the date and in the week text', async () => {
  const page=createPage();await page.context.loadRoutine();
  const label=page.document.getElementById('maid-day');
  for (const [day,comes] of [['2026-12-29',true],['2026-12-30',false],['2027-01-04',true],['2027-01-13',false],['2027-01-17',false],['2027-01-29',true]]) {
    page.context.chooseDay(day);
    assert.equal(label.hidden,!comes,day);
  }
  const week=training=>vm.runInContext(`buildWeekText(loadedRoutine,'2027-01-04',${training})`,page.context);
  assert.equal(week(false).split('Maid comes').length,5);
  assert(!week(true).includes('Maid comes'));
  assert.throws(()=>sandbox.normalizeRoutine({...routine,maidDays:['2027-02-30']}));
});
test('official 2027 holidays are labeled and close the office and college', async () => {
  const page=createPage();await page.context.loadRoutine();
  const label=page.document.getElementById('holiday-day'),office=page.document.getElementById('activity-office'),teaching=page.document.getElementById('activity-teaching');
  for (const day of ['2026-12-31','2027-01-01','2027-03-08','2027-04-14','2027-04-15','2027-04-16','2027-05-03','2027-12-02']) {
    page.context.chooseDay(day);
    assert.equal(label.hidden,false,day);assert.match(label.textContent,/^Holiday: /);
    assert.equal(office.hidden,true,day);assert.equal(teaching.hidden,true,day);
    assert.equal(state(day,'19:10').current,null,day);
  }
  page.context.chooseDay('2027-04-13');
  const boxes=page.document.getElementById('week-days').children;
  assert.deepEqual([0,1,2,3,4,5,6].filter(i=>boxes[i].classList.contains('is-holiday')),[2,3,4]);
  assert.match(boxes[2].attributes['aria-label'],/, holiday: Lao New Year$/);
  // The Women's Union day is only a label: the day off is for women.
  page.context.chooseDay('2027-07-20');
  assert.equal(label.hidden,false);assert.equal(office.hidden,false);
  page.context.chooseDay('2027-04-19');
  assert.equal(label.hidden,true);assert.equal(office.hidden,false);assert.equal(teaching.hidden,false);
  const week=training=>vm.runInContext(`buildWeekText(loadedRoutine,'2027-04-12',${training})`,page.context);
  assert.equal(week(false).split('Holiday: Lao New Year').length,4);
  assert.equal(week(false).split('Office closed').length,4);
  assert(!week(true).includes('Holiday:'));
  for (const bad of [[{date:'2027-02-30',name:'x'}],[{date:'2027-01-01'}]]) assert.throws(()=>sandbox.normalizeRoutine({...routine,holidays:bad}));
});
test('plates show their parts, open swap lists and appear in the download',async()=>{
  const page=createPage();await page.context.loadRoutine();
  const details=page.document.getElementById('nutrition-details');
  const cards=details.querySelectorAll('.plate');
  assert.equal(cards.length,routine.plates.length);
  const lunch=cards[1];
  assert.match(lunch.querySelector('.plate-diagram').attributes.style,/conic-gradient/);
  const buttons=lunch.querySelectorAll('button');
  assert.deepEqual(buttons.map(button=>button.querySelector('strong').textContent),['Vegetables','Protein']);
  assert(lunch.textContent.includes('Brown rice')&&lunch.textContent.includes('Fixed'));
  buttons[1].click();
  assert(page.document.getElementById('food-dialog').open);
  assert.equal(page.document.getElementById('food-title').textContent,'Lunch and dinner protein');
  const list=page.document.getElementById('food-list');
  assert.equal(list.children.length,routine.foodGroups.find(group=>group.id==='main-protein').items.length);
  assert(list.textContent.includes('210 kcal · 46 g protein · Max 2 plates a week'));
  buttons[0].click();
  assert(list.textContent.includes('Morning glory')&&!list.textContent.includes('Salmon'));
  const text=page.context.buildRoutineText(sandbox.normalizeRoutine(routine));
  for(const plate of routine.plates) assert(text.includes(plate.title));
  for(const group of routine.foodGroups) for(const food of group.items) assert(text.includes(food.name));
});
test('plates are optional and reject unknown swap lists',async()=>{
  const {plates,foodGroups,...plain}=routine;
  const page=createPage(plain);await page.context.loadRoutine();
  assert.equal(page.document.getElementById('nutrition-details').querySelectorAll('.plate').length,0);
  assert.equal(page.errors.length,0);
  const bad=structuredClone(routine);bad.plates[0].parts[0].swaps='missing';
  assert.throws(()=>sandbox.normalizeRoutine(bad),/swap list/);
  assert.throws(()=>sandbox.normalizeRoutine({...routine,foodGroups:[...foodGroups,foodGroups[0]]}),/unique/);
});
