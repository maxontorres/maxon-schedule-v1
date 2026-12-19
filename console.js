// Routine data comes from schedule.json. Times use 24-hour HH:MM strings.
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
let scheduleRows = [], schedule = [];
// An exercise is a plain name, or an object with a name plus optional load, change, sets, rest and tip text.
const exerciseFields = ["name", "load", "change", "sets", "rest", "transition", "tip"];
function validExercise(exercise) {
  if (typeof exercise === "string") return !!exercise.trim();
  return !!exercise && typeof exercise === "object" && !Array.isArray(exercise) && typeof exercise.name === "string" && !!exercise.name.trim()
    && Object.entries(exercise).every(([key, value]) => exerciseFields.includes(key) && typeof value === "string");
}
function normalizeWorkouts(workouts) {
  if (!workouts || typeof workouts !== "object" || Array.isArray(workouts)) throw new Error("Workouts must be keyed by weekday.");
  return Object.fromEntries(Object.entries(workouts).map(([day, workout]) => {
    const muscleGroup = workout?.name ?? workout?.muscleGroup;
    if (!weekdays.includes(day) || !workout || typeof muscleGroup !== "string" || !Array.isArray(workout.exercises) || workout.exercises.some(exercise => !validExercise(exercise)) || (workout.optional !== undefined && typeof workout.optional !== "boolean")) throw new Error("Each workout needs a name and an ordered exercise list on a valid weekday.");
    for (const field of ["warmup", "duration", "priority"]) if (workout[field] !== undefined && typeof workout[field] !== "string") throw new Error("Workout notes must be text.");
    return [day, {...workout, muscleGroup, exercises: workout.exercises.map(exercise => typeof exercise === "string" ? {name: exercise} : exercise)}];
  }));
}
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
    !place || typeof place.id !== "string" || !/^[a-z0-9-]+$/.test(place.id) || typeof place.name !== "string" || !place.name.trim()
  ))) throw new Error("Places need an id and a name.");
  const places = new Map((routine.places || []).map(place => [place.id, place]));
  if (places.size !== (routine.places || []).length) throw new Error("Place IDs must be unique.");
  // Rosters live in the untracked students.js, keyed by class name. Each is a list of names,
  // or {students, activities} where every activity (a column) has a title, an optional date and marks by student name.
  if (routine.students !== undefined && (!routine.students || typeof routine.students !== "object" || Array.isArray(routine.students))) throw new Error("Student rosters need a list of names for each class.");
  const students = {};
  for (const [key, entry] of Object.entries(routine.students || {})) {
    const names = Array.isArray(entry) ? entry : entry?.students;
    if (!Array.isArray(names) || names.some(name => typeof name !== "string" || !name.trim())) throw new Error("Student rosters need a list of names for each class.");
    const activities = Array.isArray(entry) ? [] : entry.activities ?? [];
    if (!Array.isArray(activities) || activities.some(activity =>
      !activity || typeof activity.title !== "string" || !activity.title.trim() ||
      (activity.marks !== undefined && (!activity.marks || typeof activity.marks !== "object" || Array.isArray(activity.marks) || Object.entries(activity.marks).some(([name, mark]) => !names.includes(name) || typeof mark !== "string")))
    )) throw new Error("Class activities need a title and marks for listed students.");
    for (const activity of activities) if (activity.date !== undefined) validateClassDate(activity.date);
    students[key] = {names, activities: activities.map(activity => ({title: activity.title, date: activity.date, marks: activity.marks || {}}))};
  }
  // Class books live in the untracked books.js; files are relative paths into the git-ignored books/ folder.
  const nonempty = value => typeof value === "string" && !!value.trim();
  if (routine.books !== undefined && (!Array.isArray(routine.books) || routine.books.some(book =>
    !book || !nonempty(book.class) || !nonempty(book.file) || /^[a-z][a-z0-9+.-]*:|^[\\/]/i.test(book.file) || (book.room !== undefined && !nonempty(book.room))
  ))) throw new Error("Class books need a class name and a relative file path.");
  const books = routine.books || [];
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
        workouts = normalizeWorkouts(item.workouts);
      }
      let workoutPlans;
      if (item.workoutPlans !== undefined) {
        if (!workouts || !Array.isArray(item.workoutPlans)) throw new Error("Dated plans need a workout routine and a list of weeks.");
        workoutPlans = item.workoutPlans.map(plan => {
          if (!plan || typeof plan.title !== "string" || !plan.title.trim()) throw new Error("Dated plans need a title.");
          validateClassDate(plan.startDate); validateClassDate(plan.endDate);
          if (plan.endDate < plan.startDate) throw new Error("A workout plan must end on or after its start date.");
          if (plan.notes !== undefined && (!Array.isArray(plan.notes) || plan.notes.some(note => typeof note !== "string"))) throw new Error("Weekly plan notes must be text.");
          const sessions = normalizeWorkouts(plan.workouts);
          if (Object.keys(sessions).some(day => !days.includes(day))) throw new Error("Dated gym sessions must match gym training days.");
          return {...plan, workouts: sessions};
        }).sort((a,b) => a.startDate.localeCompare(b.startDate));
        for (let index=1; index<workoutPlans.length; index++) if (workoutPlans[index].startDate <= workoutPlans[index-1].endDate) throw new Error("Workout plan dates must not overlap.");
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
          // "Class name (room)" narrows a roster to one room when the same class runs in several.
          const roomKey = course.room === undefined ? undefined : `${course.name} (${course.room})`;
          const roster = roomKey !== undefined && Object.hasOwn(students, roomKey) ? students[roomKey] : Object.hasOwn(students, course.name) ? students[course.name] : undefined;
          const book = books.find(entry => entry.class === course.name && (entry.room === undefined || entry.room === course.room));
          return {...course, students: roster?.names, activities: roster?.activities, book: book?.file, days: classDays.map(day => weekdays.indexOf(day))};
        });
      }
      return {...item, place: places.get(item.place), workouts, workoutPlans, classes, start, end: finish < start ? finish + 1440 : finish, days: days.map(day => weekdays.indexOf(day))};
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
  if (!document.getElementById("workout-page").hidden) return;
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
  for (const view of workoutViews) view.update(weekday, iso);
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
    placeLine.replaceChildren(...(current?.place ? [makePlaceTag(current.place)] : []));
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
  const liveWorkout = current?.workouts && workoutForDate(current, today).workout;
  const icon = current ? makeIcon(current, liveWorkout?.icon) : makeIcon({icon: "free", color: "free"});
  nowIcon.replaceChildren(icon);
  const nextIcon = document.getElementById("next-icon");
  if (nextIcon) {
    if (next) {
      const nextDate = shiftDay(today, Math.floor(next.start / 1440));
      nextIcon.replaceChildren(makeIcon(next, next.workouts ? workoutForDate(next, nextDate).workout?.icon : undefined));
    } else nextIcon.replaceChildren();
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
function exerciseText(exercise) {
  const load = exercise.load && `${exercise.load}${exercise.change ? ` (${exercise.change})` : ""}`;
  const details = [load, exercise.sets, exercise.rest && `rest ${exercise.rest}`, exercise.transition && `before next ${exercise.transition}`].filter(Boolean).join(" · ");
  return `${exercise.name}${details ? ` — ${details}` : ""}${exercise.tip ? `. ${exercise.tip}` : ""}`;
}
function workoutForDate(item, iso) {
  const day = weekdays[new Date(iso + "T00:00:00Z").getUTCDay()];
  const plan = item.workoutPlans?.find(plan => plan.startDate <= iso && iso <= plan.endDate);
  if (plan) return {day, date: iso, plan, status: "dated", workout: plan.workouts[day]};
  const base = item.workouts?.[day];
  if (item.workoutPlans?.length && iso >= item.workoutPlans[0].startDate) return {day, date: iso, status: "missing", workout: base && {...base, exercises: []}};
  return {day, date: iso, status: "reference", workout: base};
}
function selectWorkout(item, weekday, iso) {
  for (let offset = 0; offset < 7; offset++) {
    const day = weekdays[(weekday + offset) % 7];
    if (item.workouts[day]) {
      const selected = iso ? workoutForDate(item, shiftDay(iso, offset)) : {day, workout: item.workouts[day]};
      if (selected.workout) return {...selected, today: offset === 0};
    }
  }
  return {day: weekdays[weekday], date: iso, workout: {muscleGroup: "No gym session", exercises: []}, today: true};
}
let openWorkoutItem = null;
const workoutPage = document.getElementById("workout-page");
const workoutDay = document.getElementById("workout-day");
const workoutDateInput = document.getElementById("workout-date");
let workoutDate = null;
const muscleGroupArt = {
  flex: {src: "icons/muscles-arms.png", alt: "Front and back views with biceps, triceps and forearms highlighted in red"},
  squat: {src: "icons/muscles-legs-core.png", alt: "Front and back views with abdominal muscles, quadriceps, hamstrings, glutes, calves and lower back highlighted in red"},
  press: {src: "icons/muscles-chest-shoulders.png", alt: "Front and back views with chest, shoulders and triceps highlighted in red"},
  pulldown: {src: "icons/muscles-back-biceps.png", alt: "Front and back views with back, rear shoulders, biceps and forearms highlighted in red"}
};
function makeMuscleGroupIcon(item, workout) {
  const art = muscleGroupArt[workout.icon];
  if (!art) return makeIcon(item, workout.icon);
  const badge = makeElement("span", "icon icon--art workout-muscle-map");
  const image = document.createElement("img");
  image.setAttribute("src", art.src);
  image.setAttribute("alt", art.alt);
  image.setAttribute("width", "384");
  image.setAttribute("height", "384");
  badge.appendChild(image);
  return badge;
}
let workoutReturnHash = "", workoutReturnScroll = 0, workoutReturnFocus = null;
const exerciseArt = {
  "Smith Machine Squat": {
    src: "icons/smith-machine-squat.png",
    alt: "Avatar squatting with a bar on his upper back attached to Smith machine guide rails"
  },
  "Romanian Deadlift": {
    src: "icons/romanian-deadlift.png",
    alt: "Avatar hinging at the hips with a barbell close to his shins and arms straight"
  },
  "Bulgarian Split Squat": {
    src: "icons/bulgarian-split-squat.png",
    alt: "Avatar lowering into a split squat with his rear foot elevated on a bench and dumbbells at his sides"
  },
  "Seated Leg Press": {
    src: "icons/seated-leg-press.png",
    alt: "Avatar seated in a leg press machine with both feet on the footplate in front of him"
  },
  "Standing Calf Raise": {
    src: "icons/standing-calf-raise.png",
    alt: "Avatar raising his heels on a low step while holding dumbbells beside his thighs"
  },
  "Hanging Knee Raise": {
    src: "icons/hanging-knee-raise.png",
    alt: "Avatar hanging from an overhead bar with straight arms and both bent knees lifted"
  },
  "Forearm Plank": {
    src: "icons/forearm-plank.png",
    alt: "Avatar holding a straight-body plank supported on his forearms and toes"
  },
  "EZ-Bar Biceps Curl": {
    src: "icons/ez-bar-biceps-curl.png",
    alt: "Avatar curling a zigzag EZ bar with an underhand grip"
  },
  "Alternating Incline Dumbbell Curl": {
    src: "icons/incline-dumbbell-curl.png",
    alt: "Avatar reclining on an incline bench, curling one dumbbell while the other arm hangs down"
  },
  "Hammer Curl": {
    src: "icons/hammer-curl.png",
    alt: "Avatar performing a dumbbell hammer curl with palms facing inward and thumbs up"
  },
  "Wrist Curl": {
    src: "icons/wrist-curl.png",
    alt: "Seated avatar with forearms supported on thighs, curling dumbbells with palms up"
  },
  "Reverse Wrist Curl": {
    src: "icons/reverse-wrist-curl.png",
    alt: "Seated avatar with forearms supported on thighs, lifting dumbbells with palms down"
  },
  "Rope Triceps Pushdown": {
    src: "icons/rope-triceps-pushdown.png",
    alt: "Avatar extending his elbows down beside his torso with a high-pulley rope attachment"
  },
  "Overhead Cable Triceps Extension": {
    src: "icons/overhead-cable-triceps-extension.gif",
    still: "icons/overhead-cable-triceps-extension.png",
    alt: "Avatar bending and straightening both elbows overhead with a cable rope for a triceps extension"
  },
  "Farmer's Carry": {
    src: "icons/farmers-carry.png",
    alt: "Avatar walking upright with a heavy dumbbell hanging at each side"
  },
  "Neutral-Grip Dead Hang": {
    src: "icons/dead-hang.png",
    alt: "Avatar hanging with straight arms, palms facing each other on parallel handles"
  },
  "Lat Pulldown": {
    src: "icons/lat-pulldown.gif",
    still: "icons/lat-pulldown.png",
    alt: "Avatar in a teal tank top performing a seated wide-grip lat pulldown, lowering the bar to the upper chest"
  }
};
function renderWorkoutOverview() {
  const selected = workoutForDate(openWorkoutItem, workoutDate);
  const workout = selected.workout || {muscleGroup: "No gym session", exercises: []};
  workoutDateInput.value = workoutDate;
  workoutDay.value = selected.workout ? selected.day : "";
  document.getElementById("workout-title").textContent = `${dayTitle(selected.day)} workout`;
  const status = selected.plan ? `${selected.plan.title} · ${selected.plan.startDate} to ${selected.plan.endDate}` : selected.status === "missing" ? "No weekly plan supplied for this date. New targets are not carried forward." : "Reference routine · these targets have no saved training date.";
  document.getElementById("workout-plan-status").textContent = status;
  const notes = [workout.warmup && `Warm-up: ${workout.warmup}`, workout.duration && `Estimated duration: ${workout.duration}`, workout.priority, ...(selected.plan?.notes || [])].filter(Boolean);
  document.getElementById("workout-notes").replaceChildren(...notes.map(note => makeElement("p", "", note)));
  document.getElementById("workout-empty").textContent = !selected.workout ? "No gym session scheduled for this date." : selected.status === "missing" ? "Send this week's training plan to add its exercises and weights." : "No exercises added for this day yet.";
  document.getElementById("workout-muscle").replaceChildren(makeMuscleGroupIcon(openWorkoutItem, workout), document.createTextNode(`${workout.muscleGroup || "Muscle group not set"}${workout.optional ? " (optional)" : ""}`));
  // Only show the Load, Sets and Rest columns when at least one exercise that day fills them in.
  const columns = [["load", "Load"], ["sets", "Sets × reps"], ["rest", "Rest"], ["transition", "Before next"]].filter(([key]) => workout.exercises.some(exercise => exercise[key]));
  const head = makeElement("tr");
  for (const [className, label] of [["num", "#"], ["illustration", "Image"], ["name", "Exercise"], ...columns]) head.appendChild(makeElement("th", className, label));
  document.getElementById("workout-head").replaceChildren(head);
  document.getElementById("workout-exercises").replaceChildren(...workout.exercises.map((exercise, index) => {
    const row = makeElement("tr");
    row.appendChild(makeElement("td", "num", String(index + 1)));
    const imageCell = makeElement("td", "illustration");
    const art = exerciseArt[exercise.name];
    if (art) {
      const picture = document.createElement("picture");
      if (art.still) {
        const source = document.createElement("source");
        source.setAttribute("media", "(prefers-reduced-motion: reduce)");
        source.setAttribute("srcset", art.still);
        picture.appendChild(source);
      }
      const illustration = document.createElement("img");
      illustration.className = "exercise-illustration";
      illustration.setAttribute("src", art.src);
      illustration.setAttribute("alt", art.alt);
      const preview = makeElement("button", "exercise-preview");
      preview.type = "button";
      preview.setAttribute("aria-label", `View ${exercise.name} details`);
      preview.setAttribute("aria-haspopup", "dialog");
      preview.setAttribute("aria-controls", "exercise-dialog");
      preview.addEventListener("click", () => openExerciseDetail(exercise, index, workout.exercises.length));
      picture.appendChild(illustration);
      preview.appendChild(picture);
      imageCell.appendChild(preview);
    }
    row.appendChild(imageCell);
    const name = makeElement("td", "name");
    name.appendChild(makeElement("strong", "", exercise.name));
    if (exercise.tip) name.appendChild(makeElement("span", "tip", exercise.tip));
    row.appendChild(name);
    for (const [key, label] of columns) {
      const cell = makeElement("td", key);
      cell.setAttribute("data-label", label);
      cell.appendChild(makeElement("span", "value", exercise[key] || "—"));
      if (key === "load" && exercise.change) cell.appendChild(makeElement("span", "change", exercise.change));
      row.appendChild(cell);
    }
    return row;
  }));
  const count = workout.exercises.length;
  const sets = workout.exercises.map(exercise => parseInt(exercise.sets, 10));
  const setTotal = sets.every(Number.isFinite) ? ` · ${sets.reduce((sum, value) => sum + value, 0)} working sets` : "";
  document.getElementById("workout-total").textContent = count ? `${count} exercise${count === 1 ? "" : "s"}${setTotal}` : "";
  document.getElementById("workout-table").hidden = count === 0;
  document.getElementById("workout-empty").hidden = count > 0;
}
function openWorkout(item, date, requestedDay, navigate = true) {
  if (workoutPage.hidden) {
    workoutReturnHash = window.location.hash;
    workoutReturnScroll = window.scrollY;
    workoutReturnFocus = document.activeElement;
  }
  openWorkoutItem = item;
  workoutDay.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(index => weekdays[index])
    .filter(day => item.workouts[day])
    .map(day => { const option = makeElement("option", "", `${dayTitle(day)}${item.workouts[day].optional ? " (optional)" : ""}`); option.value = day; return option; }));
  const baseDate = date ? localCalendarDay(date).iso : displayedDay || localCalendarDay(new Date()).iso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDay || "")) {
    validateClassDate(requestedDay);
    workoutDate = requestedDay;
  } else if (item.workouts[requestedDay]) {
    const monday = shiftDay(baseDate, -((new Date(baseDate).getUTCDay()+6)%7));
    workoutDate = shiftDay(monday, (weekdays.indexOf(requestedDay)+6)%7);
  } else workoutDate = selectWorkout(item, new Date(baseDate).getUTCDay(), baseDate).date;
  renderWorkoutOverview();
  document.getElementById("agenda-page").hidden = true;
  workoutPage.hidden = false;
  if (navigate) window.location.hash = `#workout/${item.id}/${workoutDate}`;
  window.scrollTo?.(0, 0);
  document.getElementById("workout-title").focus({preventScroll: true});
}
function closeWorkout() {
  const detail = document.getElementById("exercise-dialog");
  if (detail.open) detail.close();
  workoutPage.hidden = true;
  document.getElementById("agenda-page").hidden = false;
  openWorkoutItem = null;
  window.scrollTo?.(0, workoutReturnScroll);
  workoutReturnFocus?.focus({preventScroll: true});
}
function followWorkoutRoute() {
  if (!scheduleReady) return;
  const route = window.location.hash.match(/^#workout\/(activity-[a-z0-9-]+)\/(monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})$/);
  const dated = route && /^\d/.test(route[2]);
  let valid = !!route;
  if (dated) try { validateClassDate(route[2]); } catch { valid = false; }
  const item = valid && schedule.find(entry => entry.id === route[1] && entry.workouts && (dated || entry.workouts[route[2]]));
  if (item) {
    if (workoutPage.hidden || openWorkoutItem?.id !== item.id || (dated ? workoutDate !== route[2] : workoutDay.value !== route[2])) openWorkout(item, null, route[2], false);
  } else if (!workoutPage.hidden) closeWorkout();
}
workoutDay.addEventListener("change", () => {
  const monday = shiftDay(workoutDate, -((new Date(workoutDate).getUTCDay()+6)%7));
  workoutDate = shiftDay(monday, (weekdays.indexOf(workoutDay.value)+6)%7);
  renderWorkoutOverview();
  // Day browsing stays within one workout history entry.
  window.history?.replaceState(null, "", `#workout/${openWorkoutItem.id}/${workoutDate}`);
});
workoutDateInput.addEventListener("change", () => {
  try { validateClassDate(workoutDateInput.value); } catch {
    workoutDateInput.value = workoutDate;
    document.getElementById("workout-plan-status").textContent = "Choose a valid workout date.";
    return;
  }
  workoutDate = workoutDateInput.value;
  renderWorkoutOverview();
  window.history?.replaceState(null, "", `#workout/${openWorkoutItem.id}/${workoutDate}`);
});
document.getElementById("workout-back").addEventListener("click", () => {
  if (window.location.hash.startsWith("#workout/")) window.location.hash = workoutReturnHash.startsWith("#workout/") ? "" : workoutReturnHash;
  closeWorkout();
});
window.addEventListener("hashchange", followWorkoutRoute);

function openExerciseDetail(exercise, index, count) {
  const art = exerciseArt[exercise.name];
  if (!art) return;
  document.getElementById("exercise-title").textContent = exercise.name;
  const image = document.getElementById("exercise-detail-image");
  document.getElementById("exercise-detail-still").setAttribute("srcset", art.still || art.src);
  image.setAttribute("src", art.src);
  image.setAttribute("alt", art.alt);
  document.getElementById("exercise-position").textContent = `Exercise ${index + 1} of ${count}`;
  const stats = document.getElementById("exercise-detail-stats");
  const fields = [["Load", exercise.load], ["Sets × reps", exercise.sets], ["Rest", exercise.rest], ["Before next exercise", exercise.transition], ["Progression", exercise.change]];
  stats.replaceChildren(...fields.filter(([, value]) => value).map(([label, value]) => {
    const group = makeElement("div");
    group.appendChild(makeElement("dt", "", label));
    group.appendChild(makeElement("dd", "", value));
    return group;
  }));
  document.getElementById("exercise-detail-tip").textContent = exercise.tip || "No technique notes added yet.";
  document.getElementById("exercise-dialog").showModal();
}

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
  const workout = entry.workouts && workoutForDate(entry, localCalendarDay(date).iso).workout;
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
    // The book and student buttons share one row.
    const actions = makeElement("div", "class-actions");
    if (course.book) {
      const link = makeElement("a", "class-book", "📖 Open book");
      link.href = course.book;
      link.target = "_blank";
      link.rel = "noopener";
      actions.appendChild(link);
    }
    if (course.students?.length) {
      const button = makeElement("button", "class-students", `👥 Students (${course.students.length})`);
      button.type = "button";
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", "students-dialog");
      button.addEventListener("click", () => openStudents(course));
      actions.appendChild(button);
    }
    if (actions.children.length) card.appendChild(actions);
    return card;
  }));
}
// The class window: one row per student, one column per activity or homework.
function openStudents(course) {
  document.getElementById("students-title").textContent = course.room ? `${course.name} · Room ${course.room}` : course.name;
  const activities = course.activities || [];
  const headRow = makeElement("tr");
  headRow.appendChild(makeElement("th", "num", "#"));
  headRow.appendChild(makeElement("th", "student", "Student"));
  for (const activity of activities) {
    const heading = makeElement("th", "activity", activity.title);
    if (activity.date) heading.appendChild(makeElement("small", "", formatClassDate(activity.date)));
    heading.setAttribute("scope", "col");
    headRow.appendChild(heading);
  }
  document.getElementById("students-head").replaceChildren(headRow);
  document.getElementById("students-rows").replaceChildren(...course.students.map((name, index) => {
    const row = makeElement("tr");
    row.appendChild(makeElement("td", "num", String(index + 1)));
    const student = makeElement("th", "student", name);
    student.setAttribute("scope", "row");
    row.appendChild(student);
    for (const activity of activities) {
      const mark = activity.marks[name];
      row.appendChild(makeElement("td", mark ? "mark" : "mark is-empty", mark || "—"));
    }
    return row;
  }));
  document.getElementById("students-empty").hidden = activities.length > 0;
  document.getElementById("students-summary").textContent = `${course.students.length} ${course.students.length === 1 ? "student" : "students"} · ${activities.length} ${activities.length === 1 ? "activity" : "activities"}`;
  document.getElementById("students-dialog").showModal();
}

// Routine rendering
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
// A place shows its name only.
function makePlaceTag(place) {
  return makeElement("span", "place", `📍 ${place.name}`);
}
const activityArt = {
  free: {src: "icons/free-time.png"},
  wake: {src: "icons/wake-bed.gif", still: "icons/wake-bed.png", size: 48},
  coffee: {src: "icons/americano.png"},
  shaker: {src: "icons/black-shaker.png"},
  glove: {src: "icons/muay-lao.png"},
  shower: {src: "icons/shower-water.gif", still: "icons/shower-water.png", size: 48},
  care: {src: "icons/shower-water.gif", still: "icons/shower-water.png", size: 48},
  briefcase: {src: "icons/office-avatar.png"},
  lunch: {src: "icons/lunch-meal.png"},
  breakfast: {src: "icons/breakfast-meal.png"},
  snack: {src: "icons/almonds-snack.png"},
  book: {src: "icons/teaching-avatar.png"},
  dinner: {src: "icons/dinner-meal.png"},
  moon: {src: "icons/sleep-avatar.png"}
};
function makeIcon(item, icon = item.icon) {
  const badge = makeElement("span", `icon icon--${item.color}`);
  badge.setAttribute("aria-hidden", "true");
  const art = activityArt[icon];
  if (art) {
    badge.className += " icon--art";
    const picture = document.createElement("picture");
    if (art.still) {
      const still = document.createElement("source");
      still.setAttribute("media", "(prefers-reduced-motion: reduce)");
      still.setAttribute("srcset", art.still);
      picture.appendChild(still);
    }
    const image = document.createElement("img");
    image.setAttribute("src", art.src);
    image.setAttribute("alt", "");
    image.setAttribute("width", String(art.size || 256));
    image.setAttribute("height", String(art.size || 256));
    picture.appendChild(image);
    badge.appendChild(picture);
    return badge;
  }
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
      if (!activityArt[item.icon] && !document.getElementById(`icon-${item.icon}`)) throw new Error(`Unknown icon: ${item.icon}`);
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
      if (item.place) description.appendChild(makePlaceTag(item.place));
      if (item.workouts && Object.keys(item.workouts).length) {
        const summary = makeElement("span", "workout-summary");
        const button = makeElement("button", "workout-overview", "View workout");
        button.type = "button";
        button.setAttribute("aria-controls", "workout-page");
        button.addEventListener("click", () => openWorkout(item));
        description.appendChild(summary);
        description.appendChild(button);
        workoutViews.push({update(weekday, iso) {
          const selected = selectWorkout(item, weekday, iso);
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
      if (item.place) lines.push(`  Place: ${item.place.name}`);
      if (item.workoutPlans?.length) lines.push("  REFERENCE ROUTINE (undated targets)");
      for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
        const workout = item.workouts?.[day];
        if (!workout || (!workout.muscleGroup && !workout.exercises.length)) continue;
        lines.push(`  ${dayTitle(day)}: ${workout.muscleGroup}${workout.optional ? " (optional)" : ""}`);
        workout.exercises.forEach((exercise, index) => lines.push(`    ${index + 1}. ${exerciseText(exercise)}`));
      }
      for (const plan of item.workoutPlans || []) {
        lines.push(`  ${plan.title}: ${plan.startDate} to ${plan.endDate}`);
        for (let iso=plan.startDate; iso<=plan.endDate; iso=shiftDay(iso,1)) {
          const day=weekdays[new Date(iso).getUTCDay()], workout=plan.workouts[day];
          if (!workout) continue;
          lines.push(`    ${dayTitle(day)} ${iso}: ${workout.muscleGroup}`);
          if (workout.warmup) lines.push(`      Warm-up: ${workout.warmup}`);
          if (workout.duration) lines.push(`      Estimated duration: ${workout.duration}`);
          workout.exercises.forEach((exercise,index)=>lines.push(`      ${index+1}. ${exerciseText(exercise)}`));
          if (workout.priority) lines.push(`      ${workout.priority}`);
        }
        for (const note of plan.notes || []) lines.push(`    ${note}`);
      }
      for (const course of item.classes || []) {
        const classDays = [1, 2, 3, 4, 5, 6, 0].filter(day => course.days.includes(day)).map(day => dayTitle(weekdays[day])).join(", ");
        lines.push(`  Class: ${course.name}`);
        if (course.room) lines.push(`    Room: ${course.room}`);
        lines.push(`    Days: ${classDays}`, `    Starts: ${formatClassDate(course.startDate)}`, `    Final exam: ${formatExamDate(course)}`);
        if (course.students?.length) lines.push("    Students:", ...course.students.map((name, index) => `      ${index + 1}. ${name}`));
        for (const activity of course.activities || []) {
          lines.push(`    ${activity.title}${activity.date ? ` (${formatClassDate(activity.date)})` : ""}:`, ...course.students.map(name => `      ${name}: ${activity.marks[name] || "—"}`));
        }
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
    // Locations, rosters and books stay out of the public repo: places.js, students.js and books.js are git-ignored and optional.
    const data = await readRoutine();
    const routine = normalizeRoutine({...data, places: data.places ?? window.routinePlaces, students: data.students ?? window.routineStudents, books: data.books ?? window.routineBooks});
    renderRoutine(routine);
    configureTimeZone(routine);
    loadedRoutine = routine;
    scheduleReady = true;
    displayedDay = null;
    activityMinute = null;
    tick();
    followWorkoutRoute();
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
