// Routine data comes from schedule.json. Times use 24-hour HH:MM strings.
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
let scheduleRows = [], schedule = [];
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
  if (routine.nutrition !== undefined && (!Array.isArray(routine.nutrition) || routine.nutrition.some(group =>
    !group || typeof group.title !== "string" || !Array.isArray(group.items) || group.items.some(line => typeof line !== "string")
  ))) throw new Error("Nutrition groups need a title and a list of text entries.");
  if (routine.places !== undefined && (!Array.isArray(routine.places) || routine.places.some(place =>
    !place || typeof place.id !== "string" || !/^[a-z0-9-]+$/.test(place.id) || typeof place.name !== "string" || !place.name.trim() || typeof place.url !== "string" || !place.url.startsWith("https://")
  ))) throw new Error("Places need an id, a name, and an https link.");
  const places = new Map((routine.places || []).map(place => [place.id, place]));
  if (places.size !== (routine.places || []).length) throw new Error("Place IDs must be unique.");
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
      if (item.nowOnly !== undefined && typeof item.nowOnly !== "boolean") throw new Error("Activity nowOnly flags must be true or false.");
      if (item.classDaysOnly !== undefined && typeof item.classDaysOnly !== "boolean") throw new Error("Activity classDaysOnly flags must be true or false.");
      // Place details live in the untracked places.js; without it (or for an unknown ID) the row simply has no place tag.
      if (item.place !== undefined && (typeof item.place !== "string" || !/^[a-z0-9-]+$/.test(item.place))) throw new Error("Activity places must be place IDs.");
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
          if (course.room !== undefined && (typeof course.room !== "string" || !course.room.trim())) throw new Error("Class rooms must be nonempty text.");
          validateClassDate(course.startDate);
          // A missing final-exam date means it is still pending; the class stays active until one is set.
          if (course.finalExamDate !== undefined) validateClassDate(course.finalExamDate);
          if (course.finalExamDate !== undefined && course.finalExamDate < course.startDate) throw new Error("The final exam must be on or after the class start date.");
          const classDays = course.days ?? days;
          if (!Array.isArray(classDays) || !classDays.length || classDays.some(day => !days.includes(day))) throw new Error("Class days must match the teaching block.");
          return {...course, days: classDays.map(day => weekdays.indexOf(day))};
        });
      }
      return {...item, place: places.get(item.place), workouts, classes, start, end: finish < start ? finish + 1440 : finish, days: days.map(day => weekdays.indexOf(day))};
    })};
  });
  return {...routine, sections};
}
let localDateFormatter, nowTimeFormatter;
function configureTimeZone(routine) {
  const timeZone = routine.timezone;
  localDateFormatter = new Intl.DateTimeFormat("en-CA", {timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  nowTimeFormatter = new Intl.DateTimeFormat("en-US", {timeZone, hour: "numeric", minute: "2-digit"});
  const zone = document.querySelector(".now-zone");
  if (zone) zone.textContent = routine.timezoneLabel;
}
function shiftDay(iso, offset) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
// classDaysOnly blocks (like weekend teaching) only exist on dates with a running class.
function offOnDate(entry, iso, weekday) {
  return !!entry.classDaysOnly && !(entry.classes || []).some(course => course.startDate <= iso && !(course.finalExamDate < iso) && course.days.includes(weekday));
}
function getScheduleState(date, entries = schedule) {
  const parts = Object.fromEntries(localDateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  const todayIso = `${parts.year}-${parts.month}-${parts.day}`;
  const weekday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const events = [];
  // Include yesterday for sleep across midnight, and a week ahead for the next activity.
  for (let offset = -1; offset <= 7; offset++) {
    const eventDay = (weekday + offset + 7) % 7;
    const eventIso = shiftDay(todayIso, offset);
    for (const entry of entries) {
      if (entry.days.includes(eventDay) && !offOnDate(entry, eventIso, eventDay)) {
        events.push({...entry, optional: entry.optional || entry.workouts?.[weekdays[eventDay]]?.optional, start: entry.start + offset * 1440, end: entry.end + offset * 1440});
      }
    }
  }
  events.sort((a, b) => a.start - b.start);
  // Later starts take priority, so lunch interrupts office time. Optional
  // activities never interrupt a required one: they are shown as "also".
  const happening = events.filter(event => event.start <= minute && event.end > minute);
  const required = happening.filter(event => !event.optional);
  const current = (required.length ? required : happening).pop() || null;
  const also = happening.filter(event => event.optional && event !== current).pop() || null;
  const next = events.find(event => event.start > minute && !event.optional) || null;
  const until = current ? Math.min(current.end, next?.start ?? Infinity) : next?.start;
  return {current, also, next, until, minute};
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
const fullDate = new Intl.DateTimeFormat("en-US", {dateStyle: "full", timeZone: "UTC"});
const shortDate = new Intl.DateTimeFormat("en-US", {weekday: "long", month: "long", day: "numeric", timeZone: "UTC"});
const weekDays = document.getElementById("week-days");
let chosenDay = null, displayedDay = null, liveDay = null;

function chooseDay(iso) {
  const now = new Date();
  chosenDay = iso === localCalendarDay(now).iso ? null : iso;
  updateActivity(now);
}
document.getElementById("previous-day").addEventListener("click", () => chooseDay(shiftDay(displayedDay, -1)));
document.getElementById("next-day").addEventListener("click", () => chooseDay(shiftDay(displayedDay, 1)));
// Swipe left or right on the schedule to change day.
const swipeArea = document.querySelector(".timeline");
let swipeStart = null;
swipeArea.addEventListener("touchstart", event => {
  const touch = event.touches[0];
  swipeStart = event.touches.length === 1 ? {x: touch.clientX, y: touch.clientY} : null;
}, {passive: true});
swipeArea.addEventListener("touchend", event => {
  if (!swipeStart || !displayedDay) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipeStart.x, dy = touch.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) chooseDay(shiftDay(displayedDay, dx < 0 ? 1 : -1));
}, {passive: true});
// Keyboard: ← and → change day, T goes back to today.
document.addEventListener("keydown", event => {
  if (!displayedDay || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest?.("input, select, textarea, dialog, [contenteditable]")) return;
  const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
  if (step) chooseDay(shiftDay(displayedDay, step));
  else if (event.key.toLowerCase() === "t" && !document.getElementById("back-today").hidden) chooseDay(null);
  else return;
  event.preventDefault();
});
document.getElementById("back-today").addEventListener("click", () => {
  chooseDay(null);
  weekDays.children[(new Date(displayedDay).getUTCDay() + 6) % 7].focus();
});

function showDay(iso, today) {
  if (displayedDay === iso && liveDay === today) return;
  document.getElementById("now-label").textContent = iso === today ? "Now" : "Now · Today";
  displayedDay = iso;
  liveDay = today;
  const weekday = new Date(iso).getUTCDay();
  const monday = shiftDay(iso, -((weekday + 6) % 7));
  // Show the year only when browsing outside the current year.
  const dateStyle = iso.slice(0, 4) === today.slice(0, 4) ? shortDate : fullDate;
  document.getElementById("schedule-date").textContent = dateStyle.format(new Date(iso));
  for (let i = 0; i < 7; i++) {
    const day = shiftDay(monday, i);
    let button = weekDays.children[i];
    if (!button) {
      button = makeElement("button");
      button.type = "button";
      button.addEventListener("click", () => chooseDay(button.value));
      weekDays.appendChild(button);
    }
    button.value = day;
    button.replaceChildren(makeElement("span", "", dayTitle(weekdays[(i + 1) % 7]).slice(0, 3)), makeElement("strong", "", Number(day.slice(-2))));
    button.classList.toggle("is-today", day === today);
    button.setAttribute("aria-label", fullDate.format(new Date(day)) + (day === today ? ", today" : ""));
    button.setAttribute("aria-pressed", String(day === iso));
  }
  document.getElementById("back-today").hidden = iso === today;
  document.getElementById("day-picker").hidden = false;
  // nowOnly activities appear in the Now card but never in the timeline.
  for (const entry of schedule) entry.row.hidden = entry.nowOnly || !entry.days.includes(weekday) || offOnDate(entry, iso, weekday);
  for (const section of document.querySelectorAll(".phase")) {
    section.hidden = ![...section.querySelectorAll(".item")].some(row => !row.hidden);
  }
  for (const view of workoutViews) view.update(weekday);
  for (const view of classViews) view.update(iso);
}
function updateActivity(date) {
  const today = localCalendarDay(date).iso;
  showDay(chosenDay || today, today);
  const {current, also, next, until, minute} = getScheduleState(date);
  document.getElementById("now-time").textContent = nowTimeFormatter.format(date);
  nowActivity.textContent = current ? activityLabel(current, date) : "Free time";
  nowActivity.href = current && !current.nowOnly ? `#${current.row.id}` : "#now";
  // The end time is on the bar (or on the Next row), so the main line is just the time left.
  const tracked = current && until !== undefined && until > current.start;
  document.getElementById("now-until").textContent = until === undefined ? "Nothing else scheduled" : `${durationLabel(until - minute)} left`;
  const track = document.getElementById("now-track");
  if (track) track.hidden = !tracked;
  if (tracked) {
    document.getElementById("now-from").textContent = formatScheduleTime(current.start);
    document.getElementById("now-to").textContent = `${scheduleDayLabel(until)}${formatScheduleTime(until)}`;
  }
  const placeLine = document.getElementById("now-place");
  if (placeLine) {
    placeLine.replaceChildren(...(current?.place ? [makePlaceLink(current.place)] : []));
    placeLine.hidden = !current?.place;
  }
  const alsoLine = document.getElementById("now-also");
  if (alsoLine) {
    alsoLine.textContent = also ? `Also now: ${activityLabel(also, date)} · until ${formatScheduleTime(also.end)}` : "";
    alsoLine.hidden = !also;
  }
  const bar = document.getElementById("now-bar");
  if (bar?.style) {
    const from = current ? current.start : minute;
    bar.style.width = current && until > from ? `${Math.min(100, Math.max(0, (minute - from) / (until - from) * 100))}%` : "0%";
  }
  const liveWorkout = current?.workouts?.[weekdays[localCalendarDay(date).weekday]];
  const icon = current ? makeIcon(current, liveWorkout?.icon) : document.createElement("span");
  if (!current) {
    icon.className = "icon icon--free";
    icon.textContent = "—";
    icon.setAttribute("aria-hidden", "true");
  }
  nowIcon.replaceChildren(icon);
  const nextIcon = document.getElementById("next-icon");
  if (nextIcon) {
    const nextWeekday = next ? localCalendarDay(new Date(date.getTime() + (next.start - minute) * 60000)).weekday : 0;
    if (next) nextIcon.replaceChildren(makeIcon(next, next.workouts?.[weekdays[nextWeekday]]?.icon)); else nextIcon.replaceChildren();
  }
  nextActivity.textContent = next ? activityLabel(next, new Date(date.getTime() + (next.start - minute) * 60000)) : "Nothing scheduled";
  nextActivity.href = next && !next.nowOnly ? `#${next.row.id}` : "#now";
  // The day goes on its own line so the time never breaks in two.
  document.getElementById("next-time").textContent = next ? `${scheduleDayLabel(next.start).replace(" · ", "\n")}${formatScheduleTime(next.start)}` : "";
  nowActivity.onclick = () => chooseDay(today);
  nextActivity.onclick = () => chooseDay(next ? shiftDay(today, Math.floor(next.start / 1440)) : today);
  for (const entry of schedule) {
    const selected = displayedDay === today && entry.row === current?.row;
    entry.row.classList.toggle("is-current", selected);
    entry.row.classList.toggle("is-past", displayedDay === today && !selected && entry.end <= minute && entry.end < 1440);
    if (selected) entry.row.setAttribute("aria-current", "true"); else entry.row.removeAttribute("aria-current");
  }
  updateDoneToggle();
  nowCard.hidden = false;
}
let activityMinute = null;
function tick() {
  const date = new Date();
  const minute = Math.floor(date.getTime() / 60000);
  if (minute !== activityMinute) {
    updateActivity(date);
    activityMinute = minute;
  }
}
setInterval(() => { if (scheduleReady) tick(); }, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && scheduleReady) tick(); });
// On today's view, finished activities are hidden behind a "Show done" button.
let showDone = false;
const doneToggle = document.getElementById("toggle-done");
function updateDoneToggle() {
  const timeline = document.querySelector(".timeline");
  const done = schedule.filter(entry => !entry.row.hidden && entry.row.classList.contains("is-past")).length;
  if (!done) showDone = false;
  timeline.classList.toggle("show-done", showDone);
  for (const section of document.querySelectorAll(".phase")) {
    const remaining = [...section.querySelectorAll(".item")].some(row => !row.hidden && !row.classList.contains("is-past"));
    section.classList.toggle("all-done", !showDone && !remaining);
  }
  if (!doneToggle) return;
  doneToggle.hidden = !done;
  doneToggle.textContent = showDone ? "Hide done" : `Show ${done} done`;
  doneToggle.setAttribute("aria-expanded", String(showDone));
}
// Finished rows (and fully finished sections) slide open or closed.
function doneTargets() {
  const targets = [];
  for (const section of document.querySelectorAll(".phase")) {
    if (section.hidden) continue;
    const rows = [...section.querySelectorAll(".item")].filter(row => !row.hidden);
    if (rows.length && rows.every(row => row.classList.contains("is-past"))) targets.push(section);
    else targets.push(...rows.filter(row => row.classList.contains("is-past")));
  }
  return targets;
}
function slide(elements, opening) {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !elements.length || !elements[0].animate) return null;
  return Promise.all(elements.map(element => {
    const style = getComputedStyle(element);
    const open = {height: `${element.offsetHeight}px`, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, marginTop: style.marginTop, opacity: 1};
    const closed = {height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", opacity: 0};
    element.style.overflow = "hidden";
    const animation = element.animate(opening ? [closed, open] : [open, closed], {duration: 280, easing: "cubic-bezier(.2,.7,.2,1)"});
    return animation.finished.catch(() => {}).finally(() => { element.style.overflow = ""; });
  }));
}
let doneAnimating = false;
doneToggle?.addEventListener("click", async () => {
  if (doneAnimating) return;
  if (!showDone) {
    showDone = true;
    updateDoneToggle();
    const running = slide(doneTargets(), true);
    if (running) { doneAnimating = true; await running; doneAnimating = false; }
    return;
  }
  const running = slide(doneTargets(), false);
  if (running) {
    doneAnimating = true;
    doneToggle.setAttribute("aria-expanded", "false");
    await running;
    doneAnimating = false;
  }
  showDone = false;
  updateDoneToggle();
});

// Nutrition slide open and closed instead of jumping.
const rules = document.getElementById("nutrition");
let rulesAnimating = false;
document.getElementById("nutrition-toggle").addEventListener("click", async event => {
  event.preventDefault();
  if (rulesAnimating) return;
  const details = document.getElementById("nutrition-details");
  const opening = !rules.open;
  rulesAnimating = true;
  if (opening) { rules.open = true; await slide([details], true); }
  else { rules.classList.add("is-closing"); await slide([details], false); rules.open = false; rules.classList.remove("is-closing"); }
  rulesAnimating = false;
});

function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function dayTitle(day) { return day[0].toUpperCase() + day.slice(1); }
function selectWorkout(item, weekday) {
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
  document.getElementById("workout-muscle").replaceChildren(makeIcon(openWorkoutItem, workout.icon), document.createTextNode(`${workout.muscleGroup || "Muscle group not set"}${workout.optional ? " (optional)" : ""}`));
  document.getElementById("workout-exercises").replaceChildren(...workout.exercises.map(exercise => makeElement("li", "", exercise)));
  document.getElementById("workout-empty").hidden = workout.exercises.length > 0;
}
function openWorkout(item, date) {
  openWorkoutItem = item;
  workoutDay.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(index => weekdays[index])
    .filter(day => item.workouts[day])
    .map(day => { const option = makeElement("option", "", `${dayTitle(day)}${item.workouts[day].optional ? " (optional)" : ""}`); option.value = day; return option; }));
  workoutDay.value = selectWorkout(item, date ? localCalendarDay(date).weekday : new Date(displayedDay).getUTCDay()).day;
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
  return (item.classes || []).filter(course => course.startDate <= local.iso && !(course.finalExamDate < local.iso) && course.days.includes(local.weekday));
}
function activityLabel(entry, date) {
  const base = entry.row.querySelector("b").textContent;
  const workout = entry.workouts?.[weekdays[localCalendarDay(date).weekday]];
  if (workout?.optional) return `${base} · ${workout.muscleGroup || "Workout"} (optional)`;
  if (!entry.classes?.length) return base;
  const courses = activeClasses(entry, date);
  return courses.length ? `${base} · ${courses.map(course => course.name).join(", ")}` : base;
}
function formatClassDate(value) {
  return new Intl.DateTimeFormat("en-US", {timeZone: "UTC", month: "short", day: "numeric", year: "numeric"}).format(new Date(`${value}T00:00:00Z`));
}
function formatExamDate(course) {
  return course.finalExamDate ? formatClassDate(course.finalExamDate) : "Pending";
}
function renderClassDetails(container, item, iso) {
  const weekday = new Date(iso).getUTCDay();
  const active = item.classes.filter(course => course.startDate <= iso && !(course.finalExamDate < iso) && (course.days.includes(weekday) || course.finalExamDate === iso));
  const future = item.classes.filter(course => course.startDate > iso && course.days.includes(weekday)).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const visible = active.length ? active : future.filter(course => course.startDate === future[0].startDate);
  if (!visible.length) {
    container.replaceChildren(makeElement("p", "class-empty", item.classes.length ? "No active classes" : "Class details not set"));
    return;
  }
  container.replaceChildren(...visible.map(course => {
    const card = makeElement("div", "class-card");
    card.appendChild(makeElement("h4", "", course.name));
    if (course.startDate > iso) card.appendChild(makeElement("span", "class-upcoming", "Upcoming"));
    if (course.room) card.appendChild(makeElement("p", "class-room", `Room ${course.room}`));
    const final = makeElement("p", course.finalExamDate === iso ? "class-final is-today" : "class-final", `Final exam: ${formatExamDate(course)}${course.finalExamDate === iso ? (iso === liveDay ? " · Today" : " · Exam day") : ""}`);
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
// A place opens Google Maps directions (the Maps app on phones).
function makePlaceLink(place) {
  const link = makeElement("a", "place", `📍 ${place.name}`);
  link.href = place.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.setAttribute("aria-label", `Directions to ${place.name}`);
  return link;
}
function makeIcon(item, icon = item.icon) {
  const badge = makeElement("span", `icon icon--${item.color}`);
  badge.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", focusable: "false"})) svg.setAttribute(key, value);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${icon}`);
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
  const nutrition = routine.nutrition || [];
  document.getElementById("nutrition").hidden = !nutrition.length;
  document.getElementById("nutrition-details").replaceChildren(...nutrition.map(group => {
    const section = makeElement("section");
    section.appendChild(makeElement("h3", "", group.title));
    const list = makeElement("ul");
    for (const line of group.items) list.appendChild(makeElement("li", "", line));
    section.appendChild(list);
    return section;
  }));
  const timeline = document.createDocumentFragment();
  const entries = [];
  workoutViews = [];
  classViews = [];
  routine.sections.forEach(section => {
    const phase = makeElement("section", "phase");
    phase.id = section.id;
    phase.tabIndex = -1;
    phase.appendChild(makeElement("h2", "", section.title));
    for (const item of section.items) {
      if (!document.getElementById(`icon-${item.icon}`)) throw new Error(`Unknown icon: ${item.icon}`);
      const row = makeElement("div", "item");
      row.id = item.id;
      row.tabIndex = -1;
      row.appendChild(makeRoutineTime(item));
      row.appendChild(makeIcon(item));
      const description = makeElement("div", "item-details");
      const title = makeElement("b", "", item.title);
      if (item.optional) title.appendChild(makeElement("span", "optional-label", " (optional)"));
      row.appendChild(title);
      if (item.note) description.appendChild(makeElement("span", "note", item.note));
      if (item.place) description.appendChild(makePlaceLink(item.place));
      if (item.workouts && Object.keys(item.workouts).length) {
        const summary = makeElement("span", "workout-summary");
        const button = makeElement("button", "workout-overview", "View workout");
        button.type = "button";
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-controls", "workout-dialog");
        button.addEventListener("click", () => openWorkout(item));
        description.appendChild(summary);
        description.appendChild(button);
        workoutViews.push({update(weekday) {
          const selected = selectWorkout(item, weekday);
          row.querySelector("use").setAttribute("href", `#icon-${selected.workout.icon || item.icon}`);
          summary.classList.toggle("optional-label", !!selected.workout.optional);
          summary.textContent = `${selected.today ? "" : "Next: "}${dayTitle(selected.day)} · ${selected.workout.muscleGroup || "Workout not set"}${selected.workout.optional ? " (optional)" : ""}`;
        }});
      }
      if (item.classes) {
        const details = makeElement("div", "class-details");
        description.appendChild(details);
        classViews.push({update(date) { renderClassDetails(details, item, date); }});
      }
      if (description.children.length) row.appendChild(description);
      phase.appendChild(row);
      entries.push({...item, sectionTitle: section.title, row});
    }
    timeline.appendChild(phase);
  });
  document.querySelector(".timeline").replaceChildren(timeline);
  schedule = entries;
  scheduleRows = entries.map(entry => entry.row);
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
  const lines = ["MAXON AGENDA", "Daily schedule", `Timezone: ${routine.timezoneLabel} (${routine.timezone})`, ""];
  for (const section of routine.sections) {
    lines.push(section.title.toUpperCase(), "-".repeat(section.title.length), "");
    for (const item of section.items) {
      if (item.nowOnly) continue;
      const overnight = item.end >= 1440 ? " (next day)" : "";
      lines.push(`${formatScheduleTime(item.start)} - ${formatScheduleTime(item.end)}${overnight}  ${item.title}${item.optional ? " (optional)" : ""}`);
      const days = item.days.length === 7 ? "Every day" : [1, 2, 3, 4, 5, 6, 0]
        .filter(day => item.days.includes(day))
        .map(day => weekdays[day][0].toUpperCase() + weekdays[day].slice(1)).join(", ");
      lines.push(`  Days: ${days}`);
      if (item.note) lines.push(`  ${item.note}`);
      if (item.place) lines.push(`  Place: ${item.place.name} (${item.place.url})`);
      for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
        const workout = item.workouts?.[day];
        if (!workout || (!workout.muscleGroup && !workout.exercises.length)) continue;
        lines.push(`  ${dayTitle(day)}: ${workout.muscleGroup}${workout.optional ? " (optional)" : ""}`);
        workout.exercises.forEach((exercise, index) => lines.push(`    ${index + 1}. ${exercise}`));
      }
      for (const course of item.classes || []) {
        const classDays = [1, 2, 3, 4, 5, 6, 0].filter(day => course.days.includes(day)).map(day => dayTitle(weekdays[day])).join(", ");
        lines.push(`  Class: ${course.name}`);
        if (course.room) lines.push(`    Room: ${course.room}`);
        lines.push(`    Days: ${classDays}`, `    Starts: ${formatClassDate(course.startDate)}`, `    Final exam: ${formatExamDate(course)}`);
      }
      lines.push("");
    }
  }
  for (const group of routine.nutrition || []) {
    lines.push(group.title.toUpperCase(), ...group.items.map(line => `- ${line}`), "");
  }
  if (baseline.length) lines.push("DAILY BASELINE", "--------------", ...baseline.map(rule => `- ${rule}`), "");
  return lines.join("\r\n");
}
function downloadRoutine() {
  if (!scheduleReady || !loadedRoutine) return;
  const blob = new Blob([buildRoutineText(loadedRoutine)], {type: "text/plain;charset=utf-8"});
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
    // Locations stay out of the public repo: places.js is git-ignored and optional.
    const data = await readRoutine();
    const routine = normalizeRoutine({...data, places: data.places ?? window.routinePlaces});
    renderRoutine(routine);
    configureTimeZone(routine);
    loadedRoutine = routine;
    scheduleReady = true;
    displayedDay = null;
    activityMinute = null;
    tick();
    downloadButton.disabled = false;
    // Honor direct activity and section links after asynchronous rendering.
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) {
      if (target.hidden) {
        const entries = schedule.filter(entry => entry.row === target || target.contains(entry.row));
        const weekday = new Date(displayedDay).getUTCDay();
        for (let offset = 1; offset < 7; offset++) {
          if (entries.some(entry => entry.days.includes((weekday + offset) % 7))) {
            chooseDay(shiftDay(displayedDay, offset));
            break;
          }
        }
      }
      target.scrollIntoView();
    }
  } catch (error) {
    scheduleReady = false;
    loadedRoutine = null;
    downloadButton.disabled = true;
    document.getElementById("day-picker").hidden = true;
    nowCard.hidden = true;
    document.querySelector(".timeline").replaceChildren(makeElement("p", "schedule-message", "Schedule unavailable. Please reload."));
    console.error("Unable to load schedule.json", error);
  } finally {
    document.querySelector(".timeline").setAttribute("aria-busy", "false");
  }
}
loadRoutine();
