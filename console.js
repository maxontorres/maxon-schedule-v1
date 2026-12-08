// A local canvas globe: no images, network requests, or animation libraries.
const canvas = document.querySelector(".hero canvas");
const ctx = canvas.getContext("2d");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const radians = Math.PI / 180;
// Simplified continental silhouettes, sampled into a digital dot surface.
const continents = [
  [[-168,70],[-140,72],[-125,60],[-108,72],[-80,60],[-55,52],[-65,45],[-82,25],[-97,16],[-105,23],[-120,33],[-130,52],[-168,60]],
  [[-81,12],[-64,10],[-48,-2],[-35,-8],[-45,-25],[-55,-36],[-68,-56],[-75,-42],[-81,-5]],
  [[-53,60],[-43,60],[-20,76],[-38,83],[-60,77]],
  [[-17,36],[10,37],[34,30],[43,12],[51,11],[40,-12],[31,-31],[18,-35],[10,-17],[-3,4],[-17,15]],
  [[-10,36],[-10,58],[8,71],[30,70],[48,55],[60,70],[100,77],[145,70],[178,65],[160,50],[140,40],[126,35],[120,20],[106,3],[98,8],[80,8],[68,24],[50,30],[36,42],[28,36],[16,40]],
  [[112,-11],[135,-12],[153,-25],[146,-39],[128,-35],[114,-24]],
  [[47,-13],[50,-16],[47,-26],[44,-24]],
  [[129,31],[141,45],[145,43],[137,33]],
  [[96,5],[107,-5],[119,-8],[129,-4],[140,-8],[151,-7],[141,-11],[120,-11],[103,-7]],
  [[173,-34],[179,-39],[169,-47],[166,-45]]
];
function insidePolygon(lon, lat, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x, y] = polygon[i], [previousX, previousY] = polygon[j];
    if ((y > lat) !== (previousY > lat) && lon < (previousX - x) * (lat - y) / (previousY - y) + x) inside = !inside;
  }
  return inside;
}
const land = [];
for (let lat = -56; lat < 82; lat += 2.8) {
  for (let lon = -180; lon < 180; lon += 2.8 / Math.cos(lat * radians)) {
    if (continents.some(polygon => insidePolygon(lon, lat, polygon))) land.push([lon, lat]);
  }
}
let width = 0, height = 0, rotation = -0.5, frame = null, lastTime = null;
function project(lon, lat) {
  const longitude = lon * radians + rotation, latitude = lat * radians;
  const x = Math.cos(latitude) * Math.sin(longitude);
  const y = Math.sin(latitude), z = Math.cos(latitude) * Math.cos(longitude);
  const tilt = 0.18, radius = Math.min(width, height) * 0.39;
  return [width / 2 + (x * Math.cos(tilt) + y * Math.sin(tilt)) * radius,
    height / 2 + (x * Math.sin(tilt) - y * Math.cos(tilt)) * radius, z];
}
function drawGlobe() {
  if (!ctx || !width || !height) return;
  ctx.clearRect(0, 0, width, height);
  const radius = Math.min(width, height) * 0.39;
  const glow = ctx.createRadialGradient(width / 2, height / 2, radius * 0.65, width / 2, height / 2, radius * 1.3);
  glow.addColorStop(0, "rgba(36,132,255,0.06)");
  glow.addColorStop(0.65, "rgba(36,132,255,0.10)");
  glow.addColorStop(1, "rgba(36,132,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.lineWidth = 0.65;
  ctx.strokeStyle = "rgba(65,157,255,0.24)";
  function gridLine(points) {
    ctx.beginPath();
    let connected = false;
    for (const [lon, lat] of points) {
      const [x, y, z] = project(lon, lat);
      if (z < 0) { connected = false; continue; }
      if (connected) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      connected = true;
    }
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    gridLine(Array.from({length: 181}, (_, i) => [i * 2 - 180, lat]));
  }
  for (let lon = -180; lon < 180; lon += 20) {
    gridLine(Array.from({length: 91}, (_, i) => [lon, i * 2 - 90]));
  }
  for (const [lon, lat] of land) {
    const [x, y, z] = project(lon, lat);
    if (z <= 0) continue;
    ctx.fillStyle = `rgba(104,190,255,${0.35 + z * 0.65})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.65, radius * 0.009) * (0.65 + z * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(87,173,255,0.5)";
  ctx.lineWidth = 1;
  ctx.stroke();
}
function resizeGlobe() {
  width = canvas.clientWidth; height = canvas.clientHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  if (ctx) ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawGlobe();
}
function animateGlobe(time) {
  if (lastTime !== null) rotation += Math.min(time - lastTime, 64) * 0.00012;
  lastTime = time;
  drawGlobe();
  frame = window.requestAnimationFrame(animateGlobe);
}
function syncAnimation() {
  if (frame !== null) window.cancelAnimationFrame(frame);
  frame = null; lastTime = null;
  if (ctx && !reducedMotion.matches && !document.hidden) frame = window.requestAnimationFrame(animateGlobe);
  else drawGlobe();
}
resizeGlobe();
syncAnimation();
window.addEventListener("resize", resizeGlobe);
reducedMotion.addEventListener("change", syncAnimation);
document.addEventListener("visibilitychange", syncAnimation);
// Routine data comes from schedule.json. Times use 24-hour HH:MM strings.
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
let scheduleRows = [], schedule = [], links = [], phases = [];
let scheduleReady = false;
let loadedRoutine = null;
let workoutViews = [], classViews = [];
const downloadButton = document.getElementById("download-schedule");
function parseRoutineTime(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Use HH:MM times in the routine.");
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}
function validateClassDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Class dates must use YYYY-MM-DD.");
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Invalid class date.");
}
function normalizeRoutine(routine) {
  if (!routine || !Array.isArray(routine.sections) || !routine.sections.length) throw new Error("The routine needs sections.");
  if (typeof routine.timezone !== "string" || typeof routine.timezoneLabel !== "string") throw new Error("The routine needs a timezone and label.");
  new Intl.DateTimeFormat("en", {timeZone: routine.timezone});
  const ids = new Set();
  function uniqueId(id) {
    if (typeof id !== "string" || !/^(phase|activity)-[a-z0-9-]+$/.test(id) || ids.has(id)) throw new Error("Routine IDs must be unique phase- or activity- IDs.");
    ids.add(id);
  }
  const sections = routine.sections.map(section => {
    uniqueId(section.id);
    if (!section.id.startsWith("phase-") || typeof section.title !== "string" || !section.title || !Array.isArray(section.items)) throw new Error("Invalid routine section.");
    return {...section, items: section.items.map(item => {
      uniqueId(item.id);
      if (!item.id.startsWith("activity-") || typeof item.title !== "string" || !item.title) throw new Error("Invalid routine activity.");
      const start = parseRoutineTime(item.start), finish = parseRoutineTime(item.end);
      if (start === finish) throw new Error("Activities need a nonzero duration.");
      const days = item.days ?? weekdays;
      if (!Array.isArray(days) || !days.length || days.some(day => !weekdays.includes(day))) throw new Error("Use weekday names for activity days.");
      if (!["amber", "mint", "blue", "lavender"].includes(item.color) || typeof item.icon !== "string" || !/^[a-z-]+$/.test(item.icon)) throw new Error("Invalid activity icon or color.");
      if (item.optional !== undefined && typeof item.optional !== "boolean") throw new Error("Activity optional flags must be true or false.");
      if (item.note !== undefined && typeof item.note !== "string") throw new Error("Activity notes must be text.");
      if (item.timeLabel !== undefined && typeof item.timeLabel !== "string") throw new Error("Activity time labels must be text.");
      let workouts;
      if (item.workouts !== undefined) {
        if (!item.workouts || typeof item.workouts !== "object" || Array.isArray(item.workouts)) throw new Error("Workouts must be keyed by weekday.");
        workouts = {};
        for (const [day, workout] of Object.entries(item.workouts)) {
          const muscleGroup = workout?.name ?? workout?.muscleGroup;
          if (!weekdays.includes(day) || !workout || typeof muscleGroup !== "string" || !Array.isArray(workout.exercises) || workout.exercises.some(exercise => typeof exercise !== "string" || !exercise.trim()) || (workout.optional !== undefined && typeof workout.optional !== "boolean")) throw new Error("Each workout needs a name and an ordered exercise list on a valid weekday.");
          workouts[day] = {...workout, muscleGroup};
        }
      }
      let classes;
      if (item.classes !== undefined) {
        if (!Array.isArray(item.classes)) throw new Error("Classes must be a list of dated terms.");
        classes = item.classes.map(course => {
          if (!course || typeof course.name !== "string" || !course.name.trim()) throw new Error("Classes need a name.");
          validateClassDate(course.startDate);
          validateClassDate(course.finalExamDate);
          if (course.finalExamDate < course.startDate) throw new Error("The final exam must be on or after the class start date.");
          const classDays = course.days ?? days;
          if (!Array.isArray(classDays) || !classDays.length || classDays.some(day => !days.includes(day))) throw new Error("Class days must match the teaching block.");
          return {...course, days: classDays.map(day => weekdays.indexOf(day))};
        });
      }
      return {...item, workouts, classes, start, end: finish < start ? finish + 1440 : finish, days: days.map(day => weekdays.indexOf(day))};
    })};
  });
  return {...routine, sections};
}
let localDateFormatter, nowTimeFormatter, formatter;
function configureTimeZone(routine) {
  const timeZone = routine.timezone;
  localDateFormatter = new Intl.DateTimeFormat("en-CA", {timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  nowTimeFormatter = new Intl.DateTimeFormat("en-US", {timeZone, hour: "numeric", minute: "2-digit"});
  formatter = new Intl.DateTimeFormat("en-GB", {timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"});
  document.getElementById("clock-label").textContent = routine.timezoneLabel;
  document.querySelector(".now-zone").textContent = routine.timezoneLabel;
}
function getScheduleState(date, entries = schedule) {
  const parts = Object.fromEntries(localDateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  const weekday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const events = [];
  // Include yesterday for sleep across midnight, and a week ahead for the next activity.
  for (let offset = -1; offset <= 7; offset++) {
    for (const entry of entries) {
      if (entry.days.includes((weekday + offset + 7) % 7)) {
        events.push({...entry, start: entry.start + offset * 1440, end: entry.end + offset * 1440});
      }
    }
  }
  events.sort((a, b) => a.start - b.start);
  // Later starts take priority, allowing lunch and snacks to interrupt office time.
  const current = events.filter(event => event.start <= minute && event.end > minute).pop() || null;
  const next = events.find(event => event.start > minute) || null;
  const until = current ? Math.min(current.end, next ? next.start : Infinity) : next?.start;
  return {current, next, until, minute};
}
function formatScheduleTime(minute) {
  const normalized = ((minute % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  return `${hour % 12 || 12}:${String(normalized % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
function scheduleDayLabel(minute) {
  const days = Math.floor(minute / 1440);
  return days > 1 ? `In ${days} days · ` : days === 1 ? "Tomorrow · " : "";
}
const nowCard = document.getElementById("now");
const nowActivity = document.getElementById("now-activity");
const nextActivity = document.getElementById("next-activity");
const nowIcon = document.getElementById("now-icon");
function updateActivity(date) {
  for (const view of workoutViews) view.update(date);
  for (const view of classViews) view.update(date);
  const {current, next, until, minute} = getScheduleState(date);
  document.getElementById("now-time").textContent = nowTimeFormatter.format(date);
  nowActivity.textContent = current ? activityLabel(current, date) : "Free time";
  nowActivity.href = current ? `#${current.row.id}` : "#now";
  document.getElementById("now-until").textContent = until === undefined ? "No upcoming activities" : `Until ${scheduleDayLabel(until)}${formatScheduleTime(until)}`;
  const icon = current ? current.row.querySelector(".icon").cloneNode(true) : document.createElement("span");
  if (!current) {
    icon.className = "icon icon--blue";
    icon.textContent = "—";
    icon.setAttribute("aria-hidden", "true");
  }
  nowIcon.replaceChildren(icon);
  nextActivity.textContent = next ? activityLabel(next, new Date(date.getTime() + (next.start - minute) * 60000)) : "Nothing scheduled";
  nextActivity.href = next ? `#${next.row.id}` : "#now";
  document.getElementById("next-time").textContent = next ? `${scheduleDayLabel(next.start)}${formatScheduleTime(next.start)}` : "";
  for (const row of scheduleRows) {
    const selected = row === current?.row;
    row.classList.toggle("is-current", selected);
    if (selected) row.setAttribute("aria-current", "true"); else row.removeAttribute("aria-current");
  }
  for (const link of document.querySelectorAll(".index-sections a")) {
    const section = document.querySelector(link.hash);
    const selected = !!current && section.contains(current.row);
    link.classList.toggle("is-current", selected);
    link.querySelector(".index-current").hidden = !selected;
  }
  nowCard.hidden = false;
}
const clock = document.getElementById("clock");
const clockMain = document.getElementById("clock-main");
const clockSeconds = document.getElementById("clock-seconds");
function updateClock(date) {
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
  clockMain.textContent = `${parts.hour}:${parts.minute}`;
  clockSeconds.textContent = `:${parts.second}`;
  clock.setAttribute("aria-label", `${formatter.format(date)} ${document.getElementById("clock-label").textContent}`);
}
let activityMinute = null;
function tick() {
  const date = new Date();
  updateClock(date);
  const minute = Math.floor(date.getTime() / 60000);
  if (minute !== activityMinute) {
    updateActivity(date);
    activityMinute = minute;
  }
}
setInterval(() => { if (scheduleReady) tick(); }, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && scheduleReady) tick(); });
function syncIndex(){
  if (!phases.length) return;
  const atBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const active = atBottom ? phases[phases.length - 1] : phases.filter(section => section.getBoundingClientRect().top <= window.innerHeight * .35).pop() || phases[0];
  for(const link of links){
    const selected = link.hash === "#"+active.id;
    link.classList.toggle("active",selected);
    if(selected) link.setAttribute("aria-current","location"); else link.removeAttribute("aria-current");
  }
}
let indexFrame = null;
window.addEventListener("scroll", () => {
  if (indexFrame !== null) return;
  indexFrame = window.requestAnimationFrame(() => { syncIndex(); indexFrame = null; });
}, {passive:true});
window.addEventListener("resize", syncIndex);
syncIndex();

function dayTitle(day) { return day[0].toUpperCase() + day.slice(1); }
function selectWorkout(item, date) {
  const parts = Object.fromEntries(localDateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  const weekday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
  for (let offset = 0; offset < 7; offset++) {
    const day = weekdays[(weekday + offset) % 7];
    if (item.workouts[day]) return {day, workout: item.workouts[day], today: offset === 0};
  }
}
let openWorkoutItem = null;
const workoutDialog = document.getElementById("workout-dialog");
const workoutDay = document.getElementById("workout-day");
function renderWorkoutOverview() {
  const workout = openWorkoutItem.workouts[workoutDay.value];
  document.getElementById("workout-title").textContent = `${dayTitle(workoutDay.value)} workout`;
  document.getElementById("workout-muscle").textContent = `${workout.muscleGroup || "Muscle group not set"}${workout.optional ? " (optional)" : ""}`;
  document.getElementById("workout-exercises").replaceChildren(...workout.exercises.map(exercise => makeElement("li", "", exercise)));
  document.getElementById("workout-empty").hidden = workout.exercises.length > 0;
}
function openWorkout(item, date = new Date()) {
  openWorkoutItem = item;
  workoutDay.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(index => weekdays[index])
    .filter(day => item.workouts[day])
    .map(day => { const option = makeElement("option", "", `${dayTitle(day)}${item.workouts[day].optional ? " (optional)" : ""}`); option.value = day; return option; }));
  workoutDay.value = selectWorkout(item, date).day;
  renderWorkoutOverview();
  workoutDialog.showModal();
}
workoutDay.addEventListener("change", renderWorkoutOverview);

function localCalendarDay(date) {
  const parts = Object.fromEntries(localDateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return {iso, weekday: new Date(`${iso}T00:00:00Z`).getUTCDay()};
}
function activeClasses(item, date) {
  const local = localCalendarDay(date);
  return (item.classes || []).filter(course => course.startDate <= local.iso && course.finalExamDate >= local.iso && course.days.includes(local.weekday));
}
function activityLabel(entry, date) {
  const base = entry.row.querySelector("b").textContent;
  if (!entry.classes?.length) return base;
  const courses = activeClasses(entry, date);
  return courses.length ? `${base} · ${courses.map(course => course.name).join(", ")}` : base;
}
function formatClassDate(value) {
  return new Intl.DateTimeFormat("en-US", {timeZone: "UTC", month: "short", day: "numeric", year: "numeric"}).format(new Date(`${value}T00:00:00Z`));
}
function renderClassDetails(container, item, date) {
  const {iso} = localCalendarDay(date);
  const active = item.classes.filter(course => course.startDate <= iso && course.finalExamDate >= iso);
  const future = item.classes.filter(course => course.startDate > iso).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const visible = active.length ? active : future.filter(course => course.startDate === future[0].startDate);
  if (!visible.length) {
    container.replaceChildren(makeElement("p", "class-empty", item.classes.length ? "No active classes" : "Class details not set"));
    return;
  }
  container.replaceChildren(...visible.map(course => {
    const card = makeElement("div", "class-card");
    card.appendChild(makeElement("h4", "", course.name));
    if (course.startDate > iso) card.appendChild(makeElement("span", "class-upcoming", "Upcoming"));
    card.appendChild(makeElement("p", "class-days", [1, 2, 3, 4, 5, 6, 0].filter(day => course.days.includes(day)).map(day => dayTitle(weekdays[day])).join(", ")));
    card.appendChild(makeElement("p", "class-dates", `Starts ${formatClassDate(course.startDate)}`));
    const final = makeElement("p", course.finalExamDate === iso ? "class-final is-today" : "class-final", `Final exam: ${formatClassDate(course.finalExamDate)}${course.finalExamDate === iso ? " · Today" : ""}`);
    card.appendChild(final);
    return card;
  }));
}

// Routine rendering
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function makeIcon(item) {
  const badge = makeElement("span", `icon icon--${item.color}`);
  badge.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", focusable: "false"})) svg.setAttribute(key, value);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${item.icon}`);
  svg.appendChild(use);
  badge.appendChild(svg);
  return badge;
}
function routineTimeLabel(item) {
  if (item.timeLabel) return item.timeLabel;
  const start = formatScheduleTime(item.start), end = formatScheduleTime(item.end);
  if (!item.showEnd) return start;
  return start.slice(-2) === end.slice(-2) ? `${start.slice(0, -3)}–${end}` : `${start}–${end}`;
}
function makeRoutineTime(item) {
  const time = makeElement("time");
  for (const piece of routineTimeLabel(item).split(/(AM|PM)/)) {
    time.appendChild(piece === "AM" || piece === "PM" ? makeElement("span", "time-period", piece) : document.createTextNode(piece));
  }
  return time;
}
function renderRoutine(routine) {
  const timeline = document.createDocumentFragment(), index = document.createDocumentFragment();
  const entries = [];
  workoutViews = [];
  classViews = [];
  routine.sections.forEach((section, position) => {
    const number = String(position + 1).padStart(2, "0");
    const phase = makeElement("section", "phase");
    phase.id = section.id;
    const heading = makeElement("h2");
    heading.appendChild(makeElement("small", "", number));
    heading.appendChild(document.createTextNode(section.title));
    phase.appendChild(heading);
    for (const item of section.items) {
      if (!document.getElementById(`icon-${item.icon}`)) throw new Error(`Unknown icon: ${item.icon}`);
      const row = makeElement("div", item.end > 1440 ? "item sleep" : "item");
      row.id = item.id;
      row.tabIndex = -1;
      row.appendChild(makeIcon(item));
      row.appendChild(makeRoutineTime(item));
      const description = makeElement("div");
      const title = makeElement("b", "", item.title);
      if (item.optional) title.appendChild(makeElement("span", "optional-label", " (optional)"));
      description.appendChild(title);
      if (item.note) description.appendChild(makeElement("span", "note", item.note));
      if (item.workouts && Object.keys(item.workouts).length) {
        const summary = makeElement("span", "workout-summary");
        const button = makeElement("button", "workout-overview", "View workout");
        button.type = "button";
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", "workout-dialog");
        button.addEventListener("click", () => openWorkout(item));
        description.appendChild(summary);
        description.appendChild(button);
        workoutViews.push({update(date) {
          const selected = selectWorkout(item, date);
          summary.textContent = `${selected.today ? "" : "Next: "}${dayTitle(selected.day)} · ${selected.workout.muscleGroup || "Workout not set"}${selected.workout.optional ? " (optional)" : ""}`;
        }});
      }
      if (item.classes) {
        const details = makeElement("div", "class-details");
        description.appendChild(details);
        classViews.push({update(date) { renderClassDetails(details, item, date); }});
      }
      row.appendChild(description);
      phase.appendChild(row);
      entries.push({...item, row});
    }
    timeline.appendChild(phase);
    const link = makeElement("a");
    link.href = `#${section.id}`;
    link.appendChild(makeElement("small", "", number));
    const copy = makeElement("span", "index-copy", section.title);
    copy.appendChild(makeElement("small", "", `${section.items.length} ${section.items.length === 1 ? "activity" : "activities"}`));
    link.appendChild(copy);
    const marker = makeElement("span", "index-current", "Now");
    marker.hidden = true;
    link.appendChild(marker);
    const arrow = makeElement("span", "index-arrow", "↗");
    arrow.setAttribute("aria-hidden", "true");
    link.appendChild(arrow);
    index.appendChild(link);
  });
  document.querySelector(".timeline").replaceChildren(timeline);
  document.querySelector(".index-sections").replaceChildren(index);
  schedule = entries;
  scheduleRows = entries.map(entry => entry.row);
  links = [...document.querySelectorAll(".index-sections a")];
  phases = [...document.querySelectorAll(".phase")];
}
// Resolve data next to the script, even when the preview document has another base URL.
const scriptSource = document.currentScript?.src;
const routineUrl = scriptSource ? new URL("schedule.json", scriptSource).href : "schedule.json";
async function readRoutine() {
  const embedded = document.getElementById("schedule-data");
  if (window.location.protocol === "file:" && embedded) return JSON.parse(embedded.textContent);
  try {
    const response = await fetch(routineUrl, {cache: "no-store"});
    if (!response.ok) throw new Error(`Schedule request failed: ${response.status}`);
    return await response.json();
  } catch (error) {
    // File URLs and some embedded previews cannot fetch neighboring JSON assets.
    if (!embedded) throw error;
    return JSON.parse(embedded.textContent);
  }
}
function buildRoutineText(routine, baseline = []) {
  const lines = ["MAXON OS", "Daily schedule", `Timezone: ${routine.timezoneLabel} (${routine.timezone})`, ""];
  for (const section of routine.sections) {
    lines.push(section.title.toUpperCase(), "-".repeat(section.title.length), "");
    for (const item of section.items) {
      const overnight = item.end >= 1440 ? " (next day)" : "";
      lines.push(`${formatScheduleTime(item.start)} - ${formatScheduleTime(item.end)}${overnight}  ${item.title}${item.optional ? " (optional)" : ""}`);
      const days = item.days.length === 7 ? "Every day" : [1, 2, 3, 4, 5, 6, 0]
        .filter(day => item.days.includes(day))
        .map(day => weekdays[day][0].toUpperCase() + weekdays[day].slice(1)).join(", ");
      lines.push(`  Days: ${days}`);
      if (item.note) lines.push(`  ${item.note}`);
      for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
        const workout = item.workouts?.[day];
        if (!workout || (!workout.muscleGroup && !workout.exercises.length)) continue;
        lines.push(`  ${dayTitle(day)}: ${workout.muscleGroup}${workout.optional ? " (optional)" : ""}`);
        workout.exercises.forEach((exercise, index) => lines.push(`    ${index + 1}. ${exercise}`));
      }
      for (const course of item.classes || []) {
        const classDays = [1, 2, 3, 4, 5, 6, 0].filter(day => course.days.includes(day)).map(day => dayTitle(weekdays[day])).join(", ");
        lines.push(`  Class: ${course.name}`, `    Days: ${classDays}`, `    Starts: ${formatClassDate(course.startDate)}`, `    Final exam: ${formatClassDate(course.finalExamDate)}`);
      }
      lines.push("");
    }
  }
  if (baseline.length) lines.push("DAILY BASELINE", "--------------", ...baseline.map(rule => `- ${rule}`), "");
  return lines.join("\r\n");
}
function downloadRoutine() {
  if (!scheduleReady || !loadedRoutine) return;
  const baseline = [...document.querySelectorAll(".rules p")].map(rule => rule.textContent.trim());
  const blob = new Blob([buildRoutineText(loadedRoutine, baseline)], {type: "text/plain;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const link = makeElement("a");
  link.href = url;
  link.download = "maxon-os-schedule.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Keep the URL alive long enough for the browser to begin the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
downloadButton.addEventListener("click", downloadRoutine);

async function loadRoutine() {
  try {
    const routine = normalizeRoutine(await readRoutine());
    renderRoutine(routine);
    configureTimeZone(routine);
    loadedRoutine = routine;
    scheduleReady = true;
    activityMinute = null;
    tick();
    syncIndex();
    document.querySelector(".index-now").hidden = false;
    downloadButton.disabled = false;
    // Honor direct activity and section links after asynchronous rendering.
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) { target.scrollIntoView(); syncIndex(); }
  } catch (error) {
    scheduleReady = false;
    loadedRoutine = null;
    downloadButton.disabled = true;
    nowCard.hidden = true;
    document.querySelector(".index-now").hidden = true;
    document.querySelector(".index-sections").replaceChildren();
    document.querySelector(".timeline").replaceChildren(makeElement("p", "schedule-message", "Schedule unavailable. Please reload."));
    console.error("Unable to load schedule.json", error);
  } finally {
    document.querySelector(".timeline").setAttribute("aria-busy", "false");
  }
}
loadRoutine();
