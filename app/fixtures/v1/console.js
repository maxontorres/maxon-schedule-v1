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
  // Plates show what a meal is made of; a part's "swaps" names the food group that can replace it.
  const filled = value => typeof value === "string" && !!value.trim();
  const foodGroups = routine.foodGroups ?? [];
  if (!Array.isArray(foodGroups) || foodGroups.some(group =>
    !group || !filled(group.id) || !filled(group.title) || (group.note !== undefined && !filled(group.note)) || !Array.isArray(group.items) || !group.items.length ||
    group.items.some(food => !food || !filled(food.name) || ["amount", "kcal", "protein", "note"].some(key => food[key] !== undefined && !filled(food[key])))
  )) throw new Error("Food groups need an id, a title and a list of named foods.");
  const foodGroupIds = new Set(foodGroups.map(group => group.id));
  if (foodGroupIds.size !== foodGroups.length) throw new Error("Food group IDs must be unique.");
  if (routine.plates !== undefined && (!Array.isArray(routine.plates) || routine.plates.some(plate =>
    !plate || !filled(plate.title) || (plate.total !== undefined && !filled(plate.total)) || !Array.isArray(plate.parts) || !plate.parts.length ||
    plate.parts.some(part => !part || !filled(part.name) || !filled(part.amount) || !(Number.isFinite(part.grams) && part.grams > 0) ||
      !["veg", "grain", "protein", "fat"].includes(part.color) || (part.swaps !== undefined && !foodGroupIds.has(part.swaps)))
  ))) throw new Error("Plates need a title and parts with a name, amount, grams, color and a known swap list.");
  if (routine.maidDays !== undefined) {
    if (!Array.isArray(routine.maidDays)) throw new Error("Maid days need a list of dates.");
    routine.maidDays.forEach(validateClassDate);
  }
  if (routine.holidays !== undefined) {
    if (!Array.isArray(routine.holidays) || routine.holidays.some(holiday => !holiday || !filled(holiday.name))) throw new Error("Holidays need a list of dates with names.");
    for (const holiday of routine.holidays) validateClassDate(holiday.date);
  }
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
  // A book can carry audio: a list of CDs, each with a title and its tracks. A track is a
  // relative path, or {file, page} when we know which Student's Book page it belongs to.
  const relativePath = value => nonempty(value) && !/^[a-z][a-z0-9+.-]*:|^[\\/]/i.test(value);
  const validTrack = track => typeof track === "string" ? relativePath(track) : !!track && relativePath(track.file) && (track.page === undefined || nonempty(track.page));
  if ((routine.books || []).some(book => book.audio !== undefined && (!Array.isArray(book.audio) || book.audio.some(cd =>
    !cd || !nonempty(cd.title) || !Array.isArray(cd.tracks) || !cd.tracks.length || !cd.tracks.every(validTrack)
  )))) throw new Error("Book audio needs CDs with a title and relative track paths.");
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
      if (item.closedDates !== undefined) {
        if (!Array.isArray(item.closedDates)) throw new Error("Closed dates must be a list of dates.");
        for (const date of item.closedDates) validateClassDate(date);
      }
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
          validateClassDate(plan.startDate);
          if (plan.endDate !== undefined) validateClassDate(plan.endDate);
          if (plan.endDate < plan.startDate) throw new Error("A workout plan must end on or after its start date.");
          if (plan.notes !== undefined && (!Array.isArray(plan.notes) || plan.notes.some(note => typeof note !== "string"))) throw new Error("Weekly plan notes must be text.");
          const sessions = normalizeWorkouts(plan.workouts);
          if (Object.keys(sessions).some(day => !days.includes(day))) throw new Error("Dated gym sessions must match gym training days.");
          return {...plan, workouts: sessions};
        }).sort((a,b) => a.startDate.localeCompare(b.startDate));
        // A plan without an endDate runs until the next plan starts, or indefinitely when it is the last one.
        for (let index=1; index<workoutPlans.length; index++) {
          const previous = workoutPlans[index-1], {startDate} = workoutPlans[index];
          if (startDate <= (previous.endDate ?? previous.startDate)) throw new Error("Workout plan dates must not overlap.");
          previous.endDate ??= shiftDay(startDate, -1);
        }
      }
      let classes;
      if (item.classes !== undefined) {
        if (!Array.isArray(item.classes)) throw new Error("Classes must be a list of dated terms.");
        classes = item.classes.map(course => {
          if (!course || typeof course.name !== "string" || !course.name.trim()) throw new Error("Classes need a name.");
          if (course.room !== undefined && (typeof course.room !== "string" || !course.room.trim())) throw new Error("Class rooms must be nonempty text.");
          validateClassDate(course.startDate);
          if (course.lessons !== undefined) {
            if (!Array.isArray(course.lessons) || course.lessons.some(lesson => !lesson || typeof lesson.title !== "string" || !lesson.title.trim())) throw new Error("Class lessons need a title and date.");
            for (const lesson of course.lessons) validateClassDate(lesson.date);
          }
          // A missing final-exam date means it is still pending; the class stays active until one is set.
          if (course.finalExamDate !== undefined) validateClassDate(course.finalExamDate);
          if (course.finalExamDate !== undefined && course.finalExamDate < course.startDate) throw new Error("The final exam must be on or after the class start date.");
          const classDays = course.days ?? days;
          if (!Array.isArray(classDays) || !classDays.length || classDays.some(day => !days.includes(day))) throw new Error("Class days must match the teaching block.");
          // "Class name (room)" narrows a roster to one room when the same class runs in several.
          const roomKey = course.room === undefined ? undefined : `${course.name} (${course.room})`;
          const roster = roomKey !== undefined && Object.hasOwn(students, roomKey) ? students[roomKey] : Object.hasOwn(students, course.name) ? students[course.name] : undefined;
          const book = books.find(entry => entry.class === course.name && (entry.room === undefined || entry.room === course.room));
          return {...course, students: roster?.names, activities: roster?.activities, book: book?.file, audio: book?.audio, days: classDays.map(day => weekdays.indexOf(day))};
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
// ISO week number: weeks start on Monday, and week 1 holds the year's first Thursday.
function weekNumber(iso) {
  const thursday = shiftDay(iso, 3 - (new Date(iso).getUTCDay() + 6) % 7);
  return Math.floor((new Date(thursday) - new Date(`${thursday.slice(0, 4)}-01-01`)) / 604800000) + 1;
}
// closedDates are one-off closures, such as the gym over New Year.
function closedOnDate(entry, iso) { return !!entry.closedDates?.includes(iso); }
// holidays only label a date; closedDates decide what is off.
function holidayName(routine, iso) { return routine?.holidays?.find(holiday => holiday.date === iso)?.name || ""; }
// classDaysOnly blocks (like weekend teaching) only exist on dates with a running class.
function offOnDate(entry, iso, weekday) {
  return closedOnDate(entry, iso) || !!entry.classDaysOnly && !(entry.classes || []).some(course => course.startDate <= iso && !(course.finalExamDate < iso) && course.days.includes(weekday));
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
// The arrows change week and keep the weekday; the day buttons pick a day.
document.getElementById("previous-week").addEventListener("click", () => chooseDay(shiftDay(displayedDay, -7)));
document.getElementById("next-week").addEventListener("click", () => chooseDay(shiftDay(displayedDay, 7)));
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
// Keyboard: ← and → change week, T goes back to today.
document.addEventListener("keydown", event => {
  if (!document.getElementById("workout-page").hidden) return;
  if (!displayedDay || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest?.("input, select, textarea, dialog, [contenteditable]")) return;
  const step = {ArrowLeft: -7, ArrowRight: 7}[event.key];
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
  document.getElementById("week-number").textContent = `Week ${weekNumber(iso)}`;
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
    const dayHoliday = holidayName(loadedRoutine, day);
    button.classList.toggle("is-holiday", !!dayHoliday);
    button.title = dayHoliday;
    button.setAttribute("aria-label", fullDate.format(new Date(day)) + (day === today ? ", today" : "") + (dayHoliday ? `, holiday: ${dayHoliday}` : ""));
    button.setAttribute("aria-pressed", String(day === iso));
  }
  document.getElementById("back-today").hidden = iso === today;
  const holiday = holidayName(loadedRoutine, iso), holidayLabel = document.getElementById("holiday-day");
  holidayLabel.textContent = holiday ? `Holiday: ${holiday}` : "";
  holidayLabel.hidden = !holiday;
  document.getElementById("maid-day").hidden = !loadedRoutine?.maidDays?.includes(iso);
  document.getElementById("day-picker").hidden = false;
  // nowOnly activities appear in the Now card but never in the timeline.
  for (const entry of schedule) entry.row.hidden = entry.nowOnly || !entry.days.includes(weekday) || offOnDate(entry, iso, weekday);
  for (const section of document.querySelectorAll(".phase")) {
    section.hidden = ![...section.querySelectorAll(".item")].some(row => !row.hidden);
  }
  for (const view of workoutViews) view.update(weekday, iso);
  for (const view of classViews) view.update(iso);
  renderDailyCheck();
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
  const nextIn = document.getElementById("next-in");
  if (nextIn) {
    nextIn.textContent = next ? `in ${durationLabel(next.start - minute)}` : "";
    nextIn.hidden = !next;
  }
  const nextPlace = document.getElementById("next-place");
  if (nextPlace) {
    nextPlace.replaceChildren(...(next?.place ? [makePlaceTag(next.place)] : []));
    nextPlace.hidden = !next?.place;
  }
  // The day goes on its own line so the time never breaks in two.
  const nextDay = next ? scheduleDayLabel(next.start).replace(" · ", "\n") : "";
  document.getElementById("next-time").replaceChildren(...(next ? [...(nextDay ? [makeElement("span", "next-day", nextDay)] : []), makeElement("span", "", formatScheduleTime(next.start))] : []));
  nowActivity.onclick = () => chooseDay(today);
  nextActivity.onclick = () => chooseDay(next ? shiftDay(today, Math.floor(next.start / 1440)) : today);
  for (const entry of schedule) {
    const selected = displayedDay === today && entry.row === current?.row;
    entry.row.classList.toggle("is-current", selected);
    entry.row.classList.toggle("is-past", displayedDay === today && !selected && entry.end <= minute && entry.end < 1440 && !(entry.training && !trainingDone(entry, today)));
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
function planDates(plan) { return plan.endDate ? `${plan.startDate} to ${plan.endDate}` : `from ${plan.startDate}`; }
function workoutForDate(item, iso) {
  const day = weekdays[new Date(iso + "T00:00:00Z").getUTCDay()];
  const plan = item.workoutPlans?.find(plan => plan.startDate <= iso && (!plan.endDate || iso <= plan.endDate));
  if (plan) return {day, date: iso, plan, status: "dated", workout: plan.workouts[day]};
  const base = item.workouts?.[day];
  if (item.workoutPlans?.length && iso >= item.workoutPlans[0].startDate) return {day, date: iso, status: "missing", workout: base && {...base, exercises: []}};
  return {day, date: iso, status: "reference", workout: base};
}
// Weight progression: a rating never changes the weight by itself. After an Easy, or two Moderates
// in a row, the next session says "Time to increase" and offers steps from the last weight used.
const effortLabels = {easy: "Easy", moderate: "Moderate"};
function parseLoad(text) {
  const match = /^(setting\s+)?(\d+(?:\.\d+)?)\s*(kg(?:\/(?:side|hand)| total)?)?$/i.exec((text || "").trim());
  return match && {prefix: match[1] ? "Setting " : "", value: Number(match[2]), unit: (match[3] || "").toLowerCase()};
}
function formatLoad(load) { return `${load.prefix}${Math.round(load.value * 100) / 100}${load.unit && ` ${load.unit}`}`; }
// Offered steps by unit; the middle or marked one matches the jumps in the supplied plans.
const loadSteps = {"kg/hand": [[1, 2, 4], 2], "kg/side": [[1.25, 2.5, 5], 2.5], "kg total": [[2.5, 5, 10], 5], "kg": [[1.25, 2.5, 5], 1.25]};
function stepsFor(load) { return loadSteps[load.unit] || [[1, 5, 10], 5]; }
function raiseLoad(load, step) { return formatLoad({...load, value: load.value + step}); }
function stepText(load, step) { return `${step < 0 ? "−" : "+"}${Math.round(Math.abs(step) * 100) / 100}${load.unit && " kg"}`; }
// Weights picked under "Time to increase", keyed by date and exercise. Once done, the weight is in the log.
const workoutTargetKey = "maxon-workout-targets-v1";
function workoutTargets() {
  try { return JSON.parse(window.localStorage?.getItem(workoutTargetKey) || "{}") || {}; } catch { return {}; }
}
function progressExercise(item, iso, exercise, log = workoutLog(), targets = workoutTargets()) {
  const day = weekdays[new Date(`${iso}T00:00:00Z`).getUTCDay()];
  const plans = item.workoutPlans || [];
  let index = plans.findIndex(plan => plan.startDate <= iso && (!plan.endDate || iso <= plan.endDate));
  if (index < 0) return {load: exercise.load, change: exercise.change};
  // A new target in a supplied plan starts over; an unchanged one carries on from the week before.
  while (index > 0) {
    const before = plans[index - 1].workouts[day]?.exercises.find(entry => entry.name === exercise.name);
    if (plans[index - 1].endDate !== shiftDay(plans[index].startDate, -1) || !before || before.load !== exercise.load || before.sets !== exercise.sets) break;
    index--;
  }
  let load = parseLoad(exercise.load), moderates = 0, due = false, last = null;
  const fixed = exercise.load && !load;
  for (const date of Object.keys(log).sort()) {
    if (date < plans[index].startDate || date >= iso || weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()] !== day) continue;
    const done = log[date].exercises?.[exercise.name];
    if (fixed || !done || !(done.load || done.reps)) continue;
    // The weight actually used is the new starting point. A bare number keeps the target's unit.
    const used = parseLoad(done.load);
    if (used) {
      if (load && !used.unit && !used.prefix) Object.assign(used, {prefix: load.prefix, unit: load.unit});
      if (load && formatLoad(used) !== formatLoad(load)) moderates = 0;
      load = used;
    }
    moderates = done.effort === "moderate" ? moderates + 1 : 0;
    due = done.effort === "easy" || moderates >= 2;
    last = {date, load: load ? formatLoad(load) : "", effort: done.effort};
  }
  if (!load) return {load: exercise.load, change: exercise.change, moderates, last};
  const base = last ? formatLoad(load) : exercise.load;
  const picked = parseLoad(targets[iso]?.[exercise.name]);
  const result = {load: base, change: last ? undefined : exercise.change, moderates, last, increase: due ? load : null};
  if (due && picked) {
    result.picked = formatLoad(picked);
    result.load = result.picked;
    if (picked.value !== load.value) result.change = stepText(load, picked.value - load.value);
  }
  return result;
}
function progressWorkout(item, selected) {
  if (selected.status !== "dated" || !selected.workout) return selected.workout;
  const log = workoutLog(), targets = workoutTargets();
  return {...selected.workout, exercises: selected.workout.exercises.map(exercise => {
    return {...exercise, ...progressExercise(item, selected.date, exercise, log, targets)};
  })};
}
function nextTargetText(item, iso, name, done) {
  const next = shiftDay(iso, 7);
  const exercise = workoutForDate(item, next).workout?.exercises.find(entry => entry.name === name);
  if (!exercise) return "";
  const {load, moderates, increase} = progressExercise(item, next, exercise, workoutLog(), {});
  if (!load) return "Tap Edit log to add the weight you used.";
  if (!parseLoad(load)) return "Next time: same target.";
  if (increase) return `Next time: time to increase. Try ${raiseLoad(increase, stepsFor(increase)[1])}.`;
  if (done.effort === "moderate" && moderates === 1) return `Next time: ${load}. One more Moderate and it's time to increase.`;
  return `Next time: ${load}`;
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
const workoutDays = document.getElementById("workout-days");
const workoutLabelDate = new Intl.DateTimeFormat("en-US", {timeZone: "UTC", month: "short", day: "numeric"});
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
  "Seated Cable Row": {
    src: "icons/seated-cable-row.png",
    alt: "Avatar seated with feet braced, rowing a low cable handle toward his abdomen"
  },
  "Chest-Supported Dumbbell Row": {
    src: "icons/chest-supported-dumbbell-row.png",
    alt: "Avatar with chest supported on an incline bench, rowing two dumbbells toward his ribs"
  },
  "Rear Delt Fly": {
    src: "icons/rear-delt-fly.png",
    alt: "Avatar hinged forward at the hips, lifting dumbbells out to both sides for a rear delt fly"
  },
  "Incline Hammer Curl": {
    src: "icons/incline-hammer-curl.png",
    alt: "Avatar reclining on an incline bench, curling a dumbbell with palms inward and thumbs up"
  },
  "Cable Biceps Curl": {
    src: "icons/cable-biceps-curl.png",
    alt: "Avatar curling a straight bar with palms up, connected to a low cable pulley"
  },
  "Leg Curl Machine": {
    src: "icons/leg-curl-machine.png",
    alt: "Avatar seated with thighs secured, curling a machine roller backward with his lower ankles"
  },
  "Barbell Bench Press": {
    src: "icons/barbell-bench-press.png",
    alt: "Avatar on a flat bench lowering a barbell toward his chest with feet planted"
  },
  "Incline Dumbbell Press": {
    src: "icons/incline-dumbbell-press.gif",
    still: "icons/incline-dumbbell-press.png",
    alt: "Avatar pressing two dumbbells upward from his upper chest on an incline bench"
  },
  "Seated Dumbbell Shoulder Press": {
    src: "icons/seated-dumbbell-shoulder-press.gif",
    still: "icons/seated-dumbbell-shoulder-press.png",
    alt: "Avatar seated upright pressing two dumbbells from shoulder height overhead"
  },
  "Dumbbell Lateral Raise": {
    src: "icons/dumbbell-lateral-raise-v4.gif",
    still: "icons/dumbbell-lateral-raise-v4.png",
    alt: "Avatar raising dumbbells from his sides to shoulder height and lowering them with neutral wrists"
  },
  "Pectoral Fly Machine": {
    src: "icons/pectoral-fly-machine.png",
    alt: "Avatar seated in a chest fly machine with arms open and hands on its handles"
  },
  "Push-ups": {
    src: "icons/push-ups.png",
    alt: "Avatar lowered into a push-up with bent elbows and a straight body supported on palms and toes"
  },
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
    src: "icons/ez-bar-biceps-curl.gif",
    still: "icons/ez-bar-biceps-curl.png",
    alt: "Avatar performing a standing EZ-bar biceps curl with both arms and an underhand grip"
  },
  "Alternating Incline Dumbbell Curl": {
    src: "icons/incline-dumbbell-curl.gif",
    still: "icons/incline-dumbbell-curl.png",
    alt: "Avatar reclining on an incline bench, alternating palms-up dumbbell curls one arm at a time"
  },
  "Hammer Curl": {
    src: "icons/hammer-curl.gif",
    still: "icons/hammer-curl.png",
    alt: "Avatar alternating standing dumbbell hammer curls with palms facing inward and thumbs up"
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
  const workout = progressWorkout(openWorkoutItem, selected) || {muscleGroup: "No gym session", exercises: []};
  document.getElementById("workout-title").textContent = `${dayTitle(selected.day)} workout`;
  // One button per training day of the shown week.
  for (const button of workoutDays.children) {
    const iso = shiftDay(mondayOf(workoutDate), (weekdays.indexOf(button.value) + 6) % 7);
    button.replaceChildren(makeElement("span", "", dayTitle(button.value).slice(0, 3)), makeElement("strong", "", workoutLabelDate.format(new Date(iso))));
    button.setAttribute("aria-label", weekTextDate.format(new Date(iso)));
    button.setAttribute("aria-pressed", String(iso === workoutDate));
  }
  const status = selected.plan ? `${selected.plan.title} · ${planDates(selected.plan)}` : selected.status === "missing" ? "No weekly plan supplied for this date. New targets are not carried forward." : "Reference routine · these targets have no saved training date.";
  document.getElementById("workout-plan-status").textContent = `${selected.workout && closedOnDate(openWorkoutItem, workoutDate) ? `${openWorkoutItem.title} closed on this date. ` : ""}${status}`;
  const notes = [workout.warmup && `Warm-up: ${workout.warmup}`, workout.duration && `Estimated duration: ${workout.duration}`, workout.priority, ...(selected.plan?.notes || [])].filter(Boolean);
  const duration = document.getElementById("workout-duration");
  if (duration) duration.textContent = workout.duration || "";
  document.getElementById("workout-notes").replaceChildren(...notes.map(note => makeElement("p", "", note)));
  document.getElementById("workout-empty").textContent = !selected.workout ? "No gym session scheduled for this date." : selected.status === "missing" ? "Send this week's training plan to add its exercises and weights." : "No exercises added for this day yet.";
  document.getElementById("workout-muscle").replaceChildren(makeMuscleGroupIcon(openWorkoutItem, workout), document.createTextNode(`${workout.muscleGroup || "Muscle group not set"}${workout.optional ? " (optional)" : ""}`));
  // Only show the Load, Sets and Rest columns when at least one exercise that day fills them in.
  const columns = [["load", "Load"], ["sets", "Sets × reps"], ["rest", "Rest"], ["transition", "Before next"]].filter(([key]) => workout.exercises.some(exercise => exercise[key]));
  // Logging is only for supplied weeks: what was actually done sits beside the targets.
  const loggable = selected.status === "dated" && workout.exercises.length > 0;
  if (workoutLogDraft && (workoutLogDraft.date !== workoutDate || !loggable)) workoutLogDraft = null;
  const saved = loggable ? workoutLog()[workoutDate] : undefined;
  const logged = hasGymLog(saved) ? saved : undefined;
  // Future sessions show the buttons too, switched off until the day comes.
  const early = loggable && workoutDate > localCalendarDay(new Date()).iso;
  const effortTitle = early ? `How was it? (opens ${formatClassDate(workoutDate)})` : "How was it?";
  const logColumns = workoutLogDraft ? [["log-load", "Done: load", "load"], ["log-reps", "Done: reps", "reps"], ["log-note", "Note", "note"]] : loggable ? [["effort", effortTitle]] : [];
  const buttons = new Map();
  const head = makeElement("tr");
  for (const [className, label] of [["num", "#"], ["illustration", "Image"], ["name", "Exercise"], ...columns, ...logColumns]) head.appendChild(makeElement("th", className, label));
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
      if (key === "load" && exercise.last?.load) cell.appendChild(makeElement("span", "last-load", `Last: ${exercise.last.load}`));
      row.appendChild(cell);
    }
    if (workoutLogDraft) {
      const entry = workoutLogDraft.exercises[exercise.name] ??= {load: "", reps: "", note: ""};
      for (const [className, label, field] of logColumns) {
        const cell = makeElement("td", className);
        cell.setAttribute("data-label", label);
        const box = makeElement("input", "student-input");
        box.type = "text";
        box.value = entry[field];
        box.setAttribute("aria-label", `${exercise.name}: ${label}`);
        box.addEventListener("input", () => { entry[field] = box.value; });
        cell.appendChild(box);
        row.appendChild(cell);
      }
    } else if (logColumns.length) {
      const entry = logged?.exercises?.[exercise.name];
      const finished = !!(entry?.load || entry?.reps);
      const cell = makeElement("td", "effort");
      if (exercise.increase && !finished) cell.appendChild(makeIncreasePanel(exercise));
      cell.appendChild(makeElement("p", "effort-title", effortTitle));
      const choices = makeElement("div", "effort-buttons");
      for (const [choice, label] of [["done", finished ? "✓ Done" : "Mark done"], ...Object.entries(effortLabels)]) {
        const button = makeElement("button", `text-button effort-${choice}`, label);
        button.type = "button";
        button.setAttribute("aria-pressed", String(choice === "done" ? finished : finished && entry.effort === choice));
        button.setAttribute("aria-label", `${exercise.name}: ${choice === "done" ? "done" : label}`);
        button.disabled = early;
        button.addEventListener("click", () => markExercise(exercise, choice));
        buttons.set(`${exercise.name}|${choice}`, button);
        choices.appendChild(button);
      }
      cell.appendChild(choices);
      if (workoutMark?.error && workoutMark.name === exercise.name) cell.appendChild(makeElement("span", "effort-error", "Could not save. Allow browser storage and try again."));
      if (entry) {
        const done = makeElement("div", "done");
        done.appendChild(makeElement("span", "value", [entry.load, entry.reps].filter(Boolean).join(" · ") || "—"));
        if (entry.note) done.appendChild(makeElement("span", "tip", entry.note));
        cell.appendChild(done);
        const next = finished && nextTargetText(openWorkoutItem, workoutDate, exercise.name, entry);
        if (next) cell.appendChild(makeElement("span", "effort-next", next));
      }
      row.appendChild(cell);
    }
    return row;
  }));
  renderWorkoutLog(selected, workout, loggable, logged);
  // Redrawing replaced the button that was tapped, so give it focus back.
  if (workoutMark) buttons.get(`${workoutMark.name}|${workoutMark.choice}`)?.focus({preventScroll: true});
  workoutMark = null;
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
  workoutDays.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(index => weekdays[index])
    .filter(day => item.workouts[day])
    .map(day => {
      const button = makeElement("button", "text-button");
      button.type = "button";
      button.value = day;
      button.addEventListener("click", () => chooseWorkoutDay(day));
      return button;
    }));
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
    if (workoutPage.hidden || openWorkoutItem?.id !== item.id || (dated ? workoutDate !== route[2] : weekdays[new Date(workoutDate).getUTCDay()] !== route[2])) openWorkout(item, null, route[2], false);
  } else if (!workoutPage.hidden) closeWorkout();
}
function chooseWorkoutDay(day) {
  workoutDate = shiftDay(mondayOf(workoutDate), (weekdays.indexOf(day) + 6) % 7);
  renderWorkoutOverview();
  // Day browsing stays within one workout history entry.
  window.history?.replaceState(null, "", `#workout/${openWorkoutItem.id}/${workoutDate}`);
}
document.getElementById("workout-back").addEventListener("click", () => {
  if (window.location.hash.startsWith("#workout/")) window.location.hash = workoutReturnHash.startsWith("#workout/") ? "" : workoutReturnHash;
  closeWorkout();
});
window.addEventListener("hashchange", followWorkoutRoute);

// The workout log: what was actually done, keyed by date and then exercise name.
// Sessions save in this browser; workout-log.js (git-ignored) holds a downloaded backup.
const workoutLogStorageKey = "maxon-workout-log-v1";
let workoutLogDraft = null, workoutLogMessage = null, workoutMark = null;
function readSavedWorkoutLog() {
  const text = window.localStorage?.getItem(workoutLogStorageKey);
  return text ? JSON.parse(text) : {};
}
function workoutLog() {
  let saved = {};
  try { saved = readSavedWorkoutLog(); } catch (error) { console.error("Could not read the saved workout log", error); }
  const file = (typeof window !== "undefined" && window.routineWorkoutLog) || {};
  const merged = {...file};
  // A browser save wins, unless workout-log.js marks that date "updated" after the save.
  for (const [date, entry] of Object.entries(saved)) {
    if (!file[date] || (entry?.savedAt || 0) >= (Date.parse(file[date].updated) || 0)) merged[date] = entry;
  }
  // A session saved with every field empty counts as removed.
  return Object.fromEntries(Object.entries(merged).filter(([, entry]) => entry && (entry.note || Object.keys(entry.exercises || {}).length || Object.keys(entry.training || {}).length || Object.keys(entry.daily || {}).length)));
}
// A date can hold only a class or a daily check; a gym session needs exercises or a note.
function hasGymLog(entry) { return !!entry && !!(entry.note || Object.keys(entry.exercises || {}).length); }
// Changes one part of a date's log and keeps the rest.
function saveLogPart(iso, part, key, value) {
  const {updated, ...session} = workoutLog()[iso] || {};
  const values = {...session[part]};
  if (value) values[key] = value; else delete values[key];
  const saved = readSavedWorkoutLog();
  saved[iso] = {...session, [part]: values, savedAt: Date.now()};
  window.localStorage.setItem(workoutLogStorageKey, JSON.stringify(saved));
}
// Classes such as Muay Lao have no exercises, so a day's log only holds that they were done.
function trainingDone(item, iso, log = workoutLog()) { return !!log[iso]?.training?.[item.id]; }
function markTraining(item, iso) { saveLogPart(iso, "training", item.id, !trainingDone(item, iso)); }
// Daily check: food on target for the shown day, screens off the night before (marked the next
// morning, saved under that night's date), and body weight.
const dailyFood = document.getElementById("daily-food"), dailyScreens = document.getElementById("daily-screens");
const dailyWeight = document.getElementById("daily-weight"), dailyStatus = document.getElementById("daily-status");
function renderDailyCheck(message = "") {
  const log = workoutLog(), iso = displayedDay, night = shiftDay(iso, -1);
  document.getElementById("daily-check").hidden = iso > liveDay;
  for (const [button, label, done] of [[dailyFood, "Food on target", log[iso]?.daily?.food], [dailyScreens, "Screens off last night", log[night]?.daily?.screens]]) {
    button.textContent = `${done ? "✓ " : ""}${label}`;
    button.setAttribute("aria-pressed", String(!!done));
  }
  const weight = log[iso]?.daily?.weight;
  dailyWeight.value = weight ? String(weight) : "";
  dailyStatus.textContent = message;
}
function saveDaily(iso, key, value, message) {
  try { saveLogPart(iso, "daily", key, value); } catch { dailyStatus.textContent = "Could not save. Allow browser storage and try again."; return; }
  renderDailyCheck(message);
}
dailyFood.addEventListener("click", () => saveDaily(displayedDay, "food", !workoutLog()[displayedDay]?.daily?.food));
dailyScreens.addEventListener("click", () => {
  const night = shiftDay(displayedDay, -1);
  saveDaily(night, "screens", !workoutLog()[night]?.daily?.screens);
});
document.getElementById("weight-help").addEventListener("click", () => document.getElementById("weight-dialog").showModal());
document.getElementById("daily-weight-form").addEventListener("submit", event => {
  event.preventDefault();
  const text = dailyWeight.value.trim().replace(",", ".");
  if (!text) { saveDaily(displayedDay, "weight", 0, "Weight removed."); return; }
  const value = Number(text);
  if (!/^\d+(\.\d+)?$/.test(text) || value < 30 || value > 300) { dailyStatus.textContent = "Enter your weight in kg, for example 80.5."; return; }
  saveDaily(displayedDay, "weight", Math.round(value * 10) / 10, "Weight saved.");
});
function renderWorkoutLog(selected, workout, loggable, logged) {
  const section = document.getElementById("workout-log");
  section.hidden = !loggable;
  if (!loggable) return;
  const status = document.getElementById("workout-log-status");
  const tools = document.getElementById("workout-log-tools");
  const note = document.getElementById("workout-log-note");
  tools.replaceChildren();
  note.replaceChildren();
  const action = (label, handler) => {
    const button = makeElement("button", "text-button", label);
    button.type = "button";
    button.addEventListener("click", handler);
    tools.appendChild(button);
    return button;
  };
  const entries = Object.values(workoutLog()), sessions = entries.filter(hasGymLog).length;
  const total = `${sessions} session${sessions === 1 ? "" : "s"} logged in total.`;
  const future = workoutDate > localCalendarDay(new Date()).iso;
  const finished = workout.exercises.filter(({name}) => logged?.exercises?.[name]?.load || logged?.exercises?.[name]?.reps).length;
  let message = logged ? `${finished} of ${workout.exercises.length} exercises done. Saved in this browser; download a backup to keep a copy. ${total}` : future ? `This session is on ${formatClassDate(workoutDate)}. You can log it on the day. ${total}` : `Not logged yet. ${total}`;
  if (workoutLogDraft) message = "Targets are filled in. Change what was different, then click Save log.";
  status.textContent = workoutLogMessage?.text || message;
  status.classList.toggle("is-error", !!workoutLogMessage?.error);
  workoutLogMessage = null;
  if (workoutLogDraft) {
    const box = makeElement("input", "student-input");
    box.type = "text";
    box.value = workoutLogDraft.note;
    box.setAttribute("aria-label", "Session note");
    box.placeholder = "Session note (how it felt, anything skipped)";
    box.addEventListener("input", () => { workoutLogDraft.note = box.value; });
    note.appendChild(box);
    action("Save log", saveWorkoutLog);
    action("Cancel", () => { workoutLogDraft = null; renderWorkoutOverview(); });
    return;
  }
  if (logged?.note) note.appendChild(makeElement("p", "", logged.note));
  const start = action(logged ? "Edit log" : "Log this session", () => {
    // A new log starts from the targets; an existing one from what was saved.
    workoutLogDraft = {date: workoutDate, note: logged?.note || "", exercises: Object.fromEntries(workout.exercises.map(exercise => {
      const done = logged?.exercises?.[exercise.name];
      return [exercise.name, logged ? {load: done?.load || "", reps: done?.reps || "", note: done?.note || ""} : {load: exercise.load || "", reps: exercise.sets || "", note: ""}];
    }))};
    renderWorkoutOverview();
  });
  start.disabled = future && !logged;
  const backup = action("Download log backup", downloadWorkoutLog);
  backup.disabled = entries.length === 0;
}
// "Time to increase": last weight, suggested steps and a custom weight. The pick becomes this session's load.
function makeIncreasePanel(exercise) {
  const {increase, last, picked} = exercise;
  const [steps, best] = stepsFor(increase);
  const panel = makeElement("div", "increase");
  panel.appendChild(makeElement("strong", "increase-title", "Time to increase"));
  panel.appendChild(makeElement("p", "", `Last time: ${last.load} (${effortLabels[last.effort]}). Try ${raiseLoad(increase, best)}.`));
  const choices = makeElement("div", "increase-steps");
  for (const step of steps) {
    const load = raiseLoad(increase, step);
    const button = makeElement("button", `text-button${step === best ? " is-suggested" : ""}`, stepText(increase, step));
    button.type = "button";
    button.setAttribute("aria-pressed", String(picked === load));
    button.setAttribute("aria-label", `${exercise.name}: ${load}${step === best ? ", suggested" : ""}`);
    button.addEventListener("click", () => pickLoad(exercise, picked === load ? "" : load));
    choices.appendChild(button);
  }
  panel.appendChild(choices);
  const custom = makeElement("div", "increase-custom");
  const box = makeElement("input", "student-input");
  box.type = "text";
  box.setAttribute("inputmode", "decimal");
  box.placeholder = `Other ${increase.unit || "setting"}`;
  box.value = picked && !steps.some(step => raiseLoad(increase, step) === picked) ? String(parseLoad(picked).value) : "";
  box.setAttribute("aria-label", `${exercise.name}: other weight`);
  const error = makeElement("span", "effort-error", workoutMark?.targetError && workoutMark.name === exercise.name ? "Could not save. Allow browser storage and try again." : "");
  error.setAttribute("role", "alert");
  const set = makeElement("button", "text-button", "Set");
  set.type = "button";
  set.setAttribute("aria-label", `${exercise.name}: set other weight`);
  const apply = () => {
    const value = box.value.trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(value) || !(Number(value) > 0)) { error.textContent = "Enter a weight, for example 12.5."; return; }
    pickLoad(exercise, formatLoad({...increase, value: Number(value)}));
  };
  set.addEventListener("click", apply);
  box.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); apply(); } });
  custom.appendChild(box);
  custom.appendChild(set);
  panel.appendChild(custom);
  panel.appendChild(error);
  return panel;
}
function pickLoad(exercise, load) {
  try {
    const targets = workoutTargets(), day = {...targets[workoutDate]};
    if (load) day[exercise.name] = load; else delete day[exercise.name];
    window.localStorage.setItem(workoutTargetKey, JSON.stringify({...targets, [workoutDate]: day}));
  } catch { workoutMark = {name: exercise.name, choice: "done", targetError: true}; }
  workoutMark ??= {name: exercise.name, choice: "done"};
  renderWorkoutOverview();
}
// One tap marks an exercise done at its target; a rating also marks it done. Tapping again undoes it.
function markExercise(exercise, choice) {
  const current = workoutLog()[workoutDate];
  const {updated, ...session} = current || {};
  const exercises = {...session.exercises};
  const {load, reps, effort, ...rest} = exercises[exercise.name] || {};
  const finished = !!(load || reps);
  workoutMark = {name: exercise.name, choice};
  if (choice === "done" && finished) {
    if (rest.note) exercises[exercise.name] = rest; else delete exercises[exercise.name];
  } else {
    const entry = {...rest, ...(finished ? {load, reps} : {load: exercise.load, reps: exercise.sets || "Done"})};
    if (choice !== "done" && effort !== choice) entry.effort = choice;
    exercises[exercise.name] = Object.fromEntries(Object.entries(entry).filter(([, value]) => value));
  }
  try {
    const saved = readSavedWorkoutLog();
    saved[workoutDate] = {...session, exercises, savedAt: Date.now()};
    window.localStorage.setItem(workoutLogStorageKey, JSON.stringify(saved));
  } catch { workoutMark.error = true; }
  renderWorkoutOverview();
}
function saveWorkoutLog() {
  const exercises = {};
  for (const [name, values] of Object.entries(workoutLogDraft.exercises)) {
    const kept = Object.fromEntries(["load", "reps", "note"].map(field => [field, values[field].trim()]).filter(([, value]) => value));
    // The rating stays with a finished exercise, though its text was edited here.
    const effort = workoutLog()[workoutLogDraft.date]?.exercises?.[name]?.effort;
    if (effort && (kept.load || kept.reps)) kept.effort = effort;
    if (Object.keys(kept).length) exercises[name] = kept;
  }
  const entry = {exercises, savedAt: Date.now()};
  const training = workoutLog()[workoutLogDraft.date]?.training;
  if (training) entry.training = training;
  const daily = workoutLog()[workoutLogDraft.date]?.daily;
  if (daily) entry.daily = daily;
  if (workoutLogDraft.note.trim()) entry.note = workoutLogDraft.note.trim();
  try {
    const saved = readSavedWorkoutLog();
    saved[workoutLogDraft.date] = entry;
    window.localStorage.setItem(workoutLogStorageKey, JSON.stringify(saved));
  } catch (error) {
    workoutLogMessage = {text: "Could not save. Your entries are still here; allow browser storage and try again.", error: true};
    renderWorkoutOverview();
    return;
  }
  workoutLogDraft = null;
  const empty = !entry.note && !Object.keys(exercises).length;
  workoutLogMessage = {text: empty ? "Every field was empty, so this session's log was removed." : "Saved in this browser. Download a backup to keep a copy."};
  renderWorkoutOverview();
}
function downloadWorkoutLog() {
  const log = Object.fromEntries(Object.entries(workoutLog()).sort(([a], [b]) => a < b ? -1 : 1));
  const url = URL.createObjectURL(new Blob([`// Private workout log\nwindow.routineWorkoutLog = ${JSON.stringify(log, null, 2)};\n`], {type: "text/javascript;charset=utf-8"}));
  const link = makeElement("a");
  link.href = url;
  link.download = "workout-log.js";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
    for (const lesson of course.lessons || []) {
      if (lesson.date === iso) card.appendChild(makeElement("p", "class-lesson", `Activity: ${lesson.title}`));
    }
    const final = makeElement("p", course.finalExamDate === iso ? "class-final is-today" : "class-final", `Final exam: ${formatExamDate(course)}${course.finalExamDate === iso ? (iso === liveDay ? " · Today" : " · Exam day") : ""}`);
    card.appendChild(final);
    // The book and student buttons share one row.
    const actions = makeElement("div", "class-actions");
    if (course.book) {
      const link = makeElement("a", "class-book");
      link.appendChild(makeGlyphLabel("book", "📖", "Open book"));
      link.href = course.book;
      link.target = "_blank";
      link.rel = "noopener";
      actions.appendChild(link);
    }
    if (course.audio?.length) {
      const total = course.audio.reduce((sum, cd) => sum + cd.tracks.length, 0);
      const button = makeElement("button", "class-audio");
      button.appendChild(makeGlyphLabel("audio", "🎧", `Audio (${total})`));
      button.type = "button";
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", "audio-dialog");
      button.addEventListener("click", () => openAudio(course));
      actions.appendChild(button);
    }
    if (course.students?.length) {
      const button = makeElement("button", "class-students");
      button.appendChild(makeGlyphLabel("students", "👥", `Students (${course.students.length})`));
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
// The audio window: one player, and the tracks of each CD as buttons. A finished track plays the next one.
function trackLabel(path) {
  const number = path.match(/(\d+)\.[a-z0-9]+$/i);
  return number ? `Track ${Number(number[1])}` : decodeURIComponent(path.split("/").pop());
}
function openAudio(course) {
  const dialog = document.getElementById("audio-dialog");
  const player = document.getElementById("audio-player");
  const nowPlaying = document.getElementById("audio-now");
  const list = document.getElementById("audio-cds");
  document.getElementById("audio-title").textContent = `${course.name} · Audio`;
  const asTrack = track => typeof track === "string" ? {file: track} : track;
  const pageLabel = page => page ? `${/[–-]/.test(page) ? "pp." : "p."} ${page}` : "";
  const queue = course.audio.flatMap(cd => cd.tracks.map(track => ({cd: cd.title, ...asTrack(track)})));
  const buttons = [];
  const play = index => {
    const track = queue[index];
    if (!track) return;
    player.src = track.file;
    player.play?.()?.catch?.(() => {});
    player.dataset.index = String(index);
    nowPlaying.textContent = `Now playing: ${track.cd} · ${trackLabel(track.file)}${track.page ? ` · Book ${pageLabel(track.page)}` : ""}`;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  };
  player.onended = () => play(Number(player.dataset.index) + 1);
  audioState.play = play;
  let index = 0;
  list.replaceChildren(...course.audio.map(cd => {
    const section = makeElement("section", "audio-cd");
    section.appendChild(makeElement("h3", "", `${cd.title} · ${cd.tracks.length} tracks`));
    const grid = makeElement("div", "audio-tracks");
    for (const entry of cd.tracks) {
      const {file, page} = asTrack(entry);
      const trackIndex = index++;
      // Each button shows the track number, with its book page underneath.
      const button = makeElement("button", "audio-track");
      button.appendChild(makeElement("strong", "", trackLabel(file).replace("Track ", "")));
      button.appendChild(makeElement("small", "", page ? pageLabel(page) : "—"));
      button.type = "button";
      button.title = `${trackLabel(file)}${page ? ` · Book ${pageLabel(page)}` : ""}`;
      button.setAttribute("aria-label", `${cd.title}, ${trackLabel(file)}${page ? `, book ${pageLabel(page)}` : ""}`);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => play(trackIndex));
      buttons.push(button);
      grid.appendChild(button);
    }
    section.appendChild(grid);
    return section;
  }));
  if (player.dataset.course !== rosterKey(course)) {
    player.removeAttribute("src");
    player.load?.();
    player.dataset.course = rosterKey(course);
    nowPlaying.textContent = "Choose a track to play.";
  } else if (player.dataset.index !== undefined) {
    buttons[Number(player.dataset.index)]?.setAttribute("aria-pressed", "true");
  }
  if (!dialog.open) dialog.showModal();
}
// Closing the audio window stops the sound.
document.getElementById("audio-dialog")?.addEventListener("close", () => document.getElementById("audio-player").pause?.());
// The player deck: play/pause, ±10 seconds, previous/next, and a block progress bar you can click or drag.
const audioState = {play: null};
function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
(function setupAudioDeck() {
  const player = document.getElementById("audio-player");
  const deck = document.getElementById("audio-deck");
  const seek = document.getElementById("audio-seek");
  const toggle = document.getElementById("audio-toggle");
  if (!player?.addEventListener || !deck || !seek || !toggle) return;
  const elapsed = document.getElementById("audio-elapsed");
  const total = document.getElementById("audio-total");
  const hasTrack = () => !!player.getAttribute("src");
  const render = () => {
    const duration = player.duration, time = player.currentTime || 0;
    const fraction = duration > 0 ? Math.min(1, time / duration) : 0;
    seek.style.setProperty("--pos", String(fraction));
    elapsed.textContent = formatClock(time);
    total.textContent = formatClock(duration);
    seek.setAttribute("aria-valuemax", String(Math.round(duration || 0)));
    seek.setAttribute("aria-valuenow", String(Math.round(time)));
    seek.setAttribute("aria-valuetext", `${formatClock(time)} of ${formatClock(duration)}`);
  };
  // While playing, redraw every frame so the bar moves smoothly instead of in jumps.
  let frame = 0;
  const loop = () => { render(); frame = player.paused ? 0 : requestAnimationFrame(loop); };
  const sync = () => {
    const playing = !player.paused;
    toggle.classList.toggle("is-playing", playing);
    toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
    deck.classList.toggle("is-empty", !hasTrack());
    if (playing && !frame) frame = requestAnimationFrame(loop);
    render();
  };
  for (const name of ["play", "pause", "ended", "emptied", "loadedmetadata", "durationchange", "timeupdate", "seeked"]) player.addEventListener(name, sync);
  const step = delta => { if (hasTrack()) player.currentTime = Math.min(Math.max(0, player.currentTime + delta), player.duration || 0); render(); };
  const jump = delta => audioState.play?.(Number(player.dataset.index ?? -1) + delta);
  toggle.addEventListener("click", () => {
    if (!hasTrack()) { audioState.play?.(0); return; }
    if (player.paused) player.play?.()?.catch?.(() => {}); else player.pause();
  });
  document.getElementById("audio-back").addEventListener("click", () => step(-10));
  document.getElementById("audio-forward").addEventListener("click", () => step(10));
  // Previous restarts the track first if it has been playing for a few seconds.
  document.getElementById("audio-prev").addEventListener("click", () => {
    if (hasTrack() && player.currentTime > 3) { player.currentTime = 0; render(); } else jump(-1);
  });
  document.getElementById("audio-next").addEventListener("click", () => jump(1));
  let dragging = false;
  const seekTo = event => {
    const box = seek.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    if (player.duration > 0) player.currentTime = fraction * player.duration;
    render();
  };
  seek.addEventListener("pointerdown", event => {
    if (!(player.duration > 0)) return;
    dragging = true;
    seek.setPointerCapture?.(event.pointerId);
    seekTo(event);
  });
  seek.addEventListener("pointermove", event => { if (dragging) seekTo(event); });
  for (const name of ["pointerup", "pointercancel"]) seek.addEventListener(name, () => { dragging = false; });
  seek.addEventListener("keydown", event => {
    const moves = {ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5, PageDown: -10, PageUp: 10};
    if (event.key in moves) step(moves[event.key]);
    else if (event.key === "Home") step(-Infinity);
    else if (event.key === "End") step(Infinity);
    else return;
    event.preventDefault();
  });
  sync();
})();
// The class window: one row per student, one column per activity or homework.
const rosterStorageKey = "maxon-student-edits-v1";
function readSavedRosters() {
  const text = window.localStorage?.getItem(rosterStorageKey);
  return text ? JSON.parse(text) : {};
}
function rosterKey(course) {
  return course.room ? `${course.name} (${course.room})` : course.name;
}
function openStudents(course, editing = false, draft = null) {
  draft ??= {students: [...course.students], activities: (course.activities || []).map(activity => ({...activity, marks: {...activity.marks}}))};
  document.getElementById("students-title").textContent = course.room ? `${course.name} · Room ${course.room}` : course.name;
  const activities = draft.activities;
  const status = document.getElementById("students-save-status");
  status.textContent = "Changes are saved in this browser. Download a backup to keep a copy.";
  status.classList.toggle("is-error", false);
  const tools = document.getElementById("students-tools");
  tools.replaceChildren();
  const action = (label, handler) => {
    const button = makeElement("button", "text-button", label);
    button.type = "button";
    button.addEventListener("click", handler);
    tools.appendChild(button);
    return button;
  };
  const input = (value, label, change, type = "text") => {
    const field = makeElement("input", "student-input");
    field.type = type;
    field.value = value;
    field.setAttribute("aria-label", label);
    field.addEventListener("input", () => change(field.value));
    return field;
  };
  if (editing) {
    action("Save changes", () => {
      const names = draft.students.map(name => name.trim());
      if (names.some(name => !name) || new Set(names).size !== names.length) {
        status.textContent = "Each student needs a different, nonempty name.";
        return;
      }
      const entry = {students: names, activities: activities.map(activity => ({title: activity.title, date: activity.date, marks: Object.fromEntries(names.map((name, index) => [name, activity.marks[index] || ""]))}))};
      try {
        const saved = readSavedRosters();
        saved[rosterKey(course)] = {...entry, savedAt: Date.now()};
        window.localStorage.setItem(rosterStorageKey, JSON.stringify(saved));
      } catch (error) {
        status.textContent = "Could not save. Your edits are still here; allow browser storage and try again.";
        return;
      }
      course.students = entry.students;
      course.activities = entry.activities;
      for (const view of classViews) view.update(displayedDay);
      openStudents(course);
      status.textContent = "Saved in this browser. Download a backup to keep a copy.";
    });
    action("Add student", () => {
      draft.students.push("");
      openStudents(course, true, draft);
    });
    // Errors show as a red warning and outline the field to fix; typing clears them.
    const showError = (message, field) => {
      status.textContent = message;
      status.classList.toggle("is-error", true);
      field.classList.toggle("is-invalid", true);
      field.setAttribute("aria-invalid", "true");
      field.focus?.();
    };
    const clearError = field => {
      field.classList.toggle("is-invalid", false);
      field.removeAttribute("aria-invalid");
      status.classList.toggle("is-error", false);
    };
    const title = input("", "New activity title", () => clearError(title));
    title.placeholder = "Activity name";
    tools.appendChild(title);
    const date = input(displayedDay, "New activity date", () => clearError(date), "date");
    tools.appendChild(date);
    const addActivity = action("Add activity", () => {
      if (!title.value.trim()) { showError("Activity name is required. Type it in the highlighted box, then click Add activity.", title); return; }
      try { validateClassDate(date.value); } catch { showError("Choose a valid date for the activity.", date); return; }
      const added = title.value.trim();
      activities.push({title: added, date: date.value, marks: {}});
      openStudents(course, true, draft);
      status.textContent = `Added “${added}”. Type the scores, then click Save changes to keep it.`;
      // Jump to the new column so it is visible even when the table scrolls sideways.
      const firstScore = document.querySelector?.("#students-rows tr td:last-child input");
      firstScore?.scrollIntoView?.({block: "nearest", inline: "end"});
      firstScore?.focus?.();
    });
    // Enter in the name or date box adds the activity.
    for (const field of [title, date]) field.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault?.(); addActivity.click(); }
    });
    action("Cancel", () => openStudents(course));
  } else {
    action("Edit names & scores", () => {
      for (const activity of activities) activity.marks = Object.fromEntries(draft.students.map((name, index) => [index, activity.marks[name] || ""]));
      openStudents(course, true, draft);
    });
    action("Download student backup", () => {
      const rosters = {...(window.routineStudents || {}), ...readSavedRosters()};
      const url = URL.createObjectURL(new Blob([`// Private student rosters\nwindow.routineStudents = ${JSON.stringify(rosters, null, 2)};\n`], {type: "text/javascript;charset=utf-8"}));
      const link = makeElement("a");
      link.href = url;
      link.download = "students.js";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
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
  document.getElementById("students-rows").replaceChildren(...draft.students.map((name, index) => {
    const row = makeElement("tr");
    row.appendChild(makeElement("td", "num", String(index + 1)));
    const student = makeElement("th", "student", name);
    if (editing) student.replaceChildren(input(name, `Student ${index + 1} name`, value => { draft.students[index] = value; }));
    student.setAttribute("scope", "row");
    row.appendChild(student);
    for (const activity of activities) {
      const mark = activity.marks[editing ? index : name];
      const cell = makeElement("td", mark ? "mark" : "mark is-empty", mark || "—");
      if (editing) cell.replaceChildren(input(mark || "", `Student ${index + 1}: ${activity.title}`, value => { activity.marks[index] = value; }));
      row.appendChild(cell);
    }
    return row;
  }));
  document.getElementById("students-empty").hidden = activities.length > 0;
  document.getElementById("students-summary").textContent = `${course.students.length} ${course.students.length === 1 ? "student" : "students"} · ${activities.length} ${activities.length === 1 ? "activity" : "activities"}`;
  const dialog = document.getElementById("students-dialog");
  if (!dialog.open) dialog.showModal();
}

// Routine rendering
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
// An emoji with its label. The emoji has its own span so a theme can swap it for a drawn icon.
// The space stays with the emoji so the text draws the same as one plain string.
function makeGlyphLabel(kind, emoji, label) {
  const wrapper = makeElement("span");
  const glyph = makeElement("span", `glyph glyph--${kind}`, `${emoji} `);
  glyph.setAttribute("aria-hidden", "true");
  wrapper.appendChild(glyph);
  wrapper.appendChild(document.createTextNode(label));
  return wrapper;
}
// A place shows its name only.
function makePlaceTag(place) {
  const tag = makeElement("span", "place");
  tag.appendChild(makeGlyphLabel("place", "📍", place.name));
  return tag;
}
const activityArt = {
  free: {src: "icons/free-time.png", kingdom: "icons/kingdom/free-time.png", lockIn: "icons/lock-in/free-time.png"},
  wake: {src: "icons/wake-bed.gif", still: "icons/wake-bed.png", size: 48, kingdom: "icons/kingdom/wake-up.png", lockIn: "icons/lock-in/wake-up.png"},
  coffee: {src: "icons/americano.png", kingdom: "icons/kingdom/americano.png"},
  shaker: {src: "icons/black-shaker.png", kingdom: "icons/kingdom/protein-shake.png"},
  glove: {src: "icons/muay-lao.png"},
  shower: {src: "icons/shower-water.gif", still: "icons/shower-water.png", size: 48, kingdom: "icons/kingdom/shower.png"},
  care: {src: "icons/shower-water.gif", still: "icons/shower-water.png", size: 48, kingdom: "icons/kingdom/shower.png"},
  briefcase: {src: "icons/office-avatar.png", kingdom: "icons/kingdom/office.png", lockIn: "icons/lock-in/office.gif", lockInStill: "icons/office-avatar.png"},
  lunch: {src: "icons/lunch-meal.png"},
  breakfast: {src: "icons/breakfast-meal.png", kingdom: "icons/kingdom/breakfast.png"},
  snack: {src: "icons/almonds-snack.png"},
  book: {src: "icons/teaching-avatar.png", kingdom: "icons/kingdom/teaching.png", lockIn: "icons/lock-in/teaching.png"},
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
    if (art.kingdom) picture.className = "activity-art--default";
    picture.appendChild(image);
    badge.appendChild(picture);
    if (art.kingdom) {
      // Keep themed art outside the default picture's reduced-motion sources.
      const themedPicture = document.createElement("picture");
      themedPicture.className = "activity-art--kingdom";
      const themedImage = document.createElement("img");
      themedImage.setAttribute("src", art.kingdom);
      themedImage.setAttribute("alt", "");
      themedImage.setAttribute("width", String(art.size || 256));
      themedImage.setAttribute("height", String(art.size || 256));
      themedPicture.appendChild(themedImage);
      badge.appendChild(themedPicture);
    }
    if (art.lockIn) {
      badge.className += " icon--lock-in-art";
      const themedPicture = document.createElement("picture");
      themedPicture.className = "activity-art--lock-in";
      if (art.lockInStill) {
        const still = document.createElement("source");
        still.setAttribute("media", "(prefers-reduced-motion: reduce)");
        still.setAttribute("srcset", art.lockInStill);
        themedPicture.appendChild(still);
      }
      const themedImage = document.createElement("img");
      themedImage.setAttribute("src", art.lockIn);
      themedImage.setAttribute("alt", "");
      themedImage.setAttribute("width", "256");
      themedImage.setAttribute("height", "256");
      themedPicture.appendChild(themedImage);
      badge.appendChild(themedPicture);
    }
    return badge;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", focusable: "false"})) svg.setAttribute(key, value);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${icon}`);
  svg.appendChild(use);
  badge.appendChild(svg);
  const kingdomArt = item.id === "activity-gym" ? "icons/kingdom/gym.png" : {
    "screens-off": "icons/kingdom/screens-off.png",
    finish: "icons/kingdom/finish-class.png",
    bag: "icons/kingdom/prepare-tomorrow.png"
  }[icon];
  if (kingdomArt) {
    badge.className += " icon--kingdom-art";
    const image = document.createElement("img");
    image.setAttribute("src", kingdomArt);
    image.setAttribute("alt", "");
    image.setAttribute("width", "256");
    image.setAttribute("height", "256");
    badge.appendChild(image);
  }
  const lockInArt = item.id === "activity-gym" ? "icons/lock-in/gym.png" : {
    "screens-off": "icons/lock-in/screens-off.png",
    finish: "icons/lock-in/finish-class.png",
    bag: "icons/lock-in/prepare-tomorrow.png"
  }[icon];
  if (lockInArt) {
    badge.className += " icon--lock-in-art";
    const image = document.createElement("img");
    image.className = "activity-art--lock-in";
    image.setAttribute("src", lockInArt);
    image.setAttribute("alt", "");
    image.setAttribute("width", "256");
    image.setAttribute("height", "256");
    badge.appendChild(image);
  }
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
function foodFacts(food) {
  return [food.kcal && `${food.kcal} kcal`, food.protein && `${food.protein} protein`, food.note].filter(Boolean).join(" · ");
}
function openFoodGroup(group) {
  document.getElementById("food-title").textContent = group.title;
  const note = document.getElementById("food-note");
  note.textContent = group.note || "";
  note.hidden = !group.note;
  const list = document.getElementById("food-list");
  // Foods without an amount, such as vegetables, fit in short columns.
  list.className = group.items.some(food => food.amount) ? "food-list" : "food-list food-list--names";
  list.replaceChildren(...group.items.map(food => {
    const row = makeElement("li");
    row.appendChild(makeElement("strong", "", food.name));
    if (food.amount) row.appendChild(makeElement("span", "food-amount", food.amount));
    const facts = foodFacts(food);
    if (facts) row.appendChild(makeElement("small", "", facts));
    return row;
  }));
  const dialog = document.getElementById("food-dialog");
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
// The slices follow food weight, with a thin gap between them. Color never stands alone: the list beside it names each part.
function plateGradient(parts) {
  const total = parts.reduce((sum, part) => sum + part.grams, 0);
  let angle = 0;
  const stops = parts.flatMap(part => {
    const start = angle;
    angle += part.grams / total * 360;
    const edge = (angle - 3).toFixed(1), end = angle.toFixed(1);
    return [`var(--plate-${part.color}) ${start.toFixed(1)}deg ${edge}deg`, `var(--field) ${edge}deg ${end}deg`];
  });
  return `conic-gradient(${stops.join(",")})`;
}
function makePlates(routine) {
  const section = makeElement("section", "plates");
  section.appendChild(makeElement("h3", "", "Plates"));
  section.appendChild(makeElement("p", "plates-hint", "Tap a part to see what can replace it. Weights are cooked."));
  for (const plate of routine.plates) {
    const card = makeElement("section", "plate");
    const heading = makeElement("div", "plate-heading");
    heading.appendChild(makeElement("h4", "", plate.title));
    if (plate.total) heading.appendChild(makeElement("p", "", plate.total));
    const diagram = makeElement("div", "plate-diagram");
    diagram.setAttribute("aria-hidden", "true");
    diagram.setAttribute("style", `background-image:${plateGradient(plate.parts)}`);
    const list = makeElement("ul", "plate-parts");
    for (const part of plate.parts) {
      const row = makeElement("li");
      const group = routine.foodGroups?.find(group => group.id === part.swaps);
      const box = makeElement(group ? "button" : "div", group ? "text-button plate-part" : "plate-part");
      const swatch = makeElement("span", `plate-swatch plate-swatch--${part.color}`);
      swatch.setAttribute("aria-hidden", "true");
      box.appendChild(swatch);
      const label = makeElement("span", "plate-label");
      label.appendChild(makeElement("strong", "", part.name));
      label.appendChild(document.createTextNode(" "));
      label.appendChild(makeElement("small", "", part.amount));
      box.appendChild(label);
      box.appendChild(document.createTextNode(" "));
      box.appendChild(makeElement("span", "plate-swaps", group ? "Swaps" : "Fixed"));
      if (group) {
        box.type = "button";
        box.setAttribute("aria-haspopup", "dialog");
        box.setAttribute("aria-controls", "food-dialog");
        box.addEventListener("click", () => openFoodGroup(group));
      }
      row.appendChild(box);
      list.appendChild(row);
    }
    card.appendChild(heading);
    card.appendChild(diagram);
    card.appendChild(list);
    section.appendChild(card);
  }
  return section;
}
function renderRoutine(routine) {
  const nutrition = routine.nutrition || [];
  const hasPlates = !!routine.plates?.length;
  document.getElementById("nutrition").hidden = !nutrition.length && !hasPlates;
  document.getElementById("nutrition-details").replaceChildren(...(hasPlates ? [makePlates(routine)] : []), ...nutrition.map(group => {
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
      if (item.training) {
        const button = makeElement("button", "text-button training-done");
        button.type = "button";
        const error = makeElement("span", "effort-error");
        error.setAttribute("role", "alert");
        let shown = null;
        const update = iso => {
          shown = iso;
          const done = trainingDone(item, iso);
          button.textContent = done ? "✓ Done" : "Mark done";
          button.disabled = iso > liveDay && !done;
          button.setAttribute("aria-pressed", String(done));
          button.setAttribute("aria-label", `${item.title}: done`);
          error.textContent = "";
        };
        button.addEventListener("click", () => {
          try { markTraining(item, shown); } catch { error.textContent = "Could not save. Allow browser storage and try again."; return; }
          update(shown);
          updateActivity(new Date());
        });
        description.appendChild(button);
        description.appendChild(error);
        classViews.push({update});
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
  if (routine.holidays?.length) lines.push("Holidays:", ...routine.holidays.map(holiday => `  ${formatClassDate(holiday.date)}: ${holiday.name}`), "");
  if (routine.maidDays?.length) lines.push(`Maid comes: ${routine.maidDays.map(formatClassDate).join("; ")}`, "");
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
      if (item.closedDates?.length) lines.push(`  Closed: ${item.closedDates.map(formatClassDate).join("; ")}`);
      if (item.place) lines.push(`  Place: ${item.place.name}`);
      if (item.workoutPlans?.length) lines.push("  REFERENCE ROUTINE (undated targets)");
      for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]) {
        const workout = item.workouts?.[day];
        if (!workout || (!workout.muscleGroup && !workout.exercises.length)) continue;
        lines.push(`  ${dayTitle(day)}: ${workout.muscleGroup}${workout.optional ? " (optional)" : ""}`);
        workout.exercises.forEach((exercise, index) => lines.push(`    ${index + 1}. ${exerciseText(exercise)}`));
      }
      const log = item.workoutPlans?.length ? workoutLog() : {};
      for (const plan of item.workoutPlans || []) {
        lines.push(`  ${plan.title}: ${planDates(plan)}`);
        const addLog = (iso, workout, heading) => {
          const done = log[iso];
          if (!hasGymLog(done)) return;
          lines.push(`      ${heading}:`);
          for (const exercise of workout.exercises) {
            const result = done.exercises?.[exercise.name];
            if (result) lines.push(`        ${exercise.name}: ${[result.load, result.reps, effortLabels[result.effort], result.note].filter(Boolean).join(" · ")}`);
          }
          if (done.note) lines.push(`        Note: ${done.note}`);
        };
        // An ongoing plan has no last date, so its week is listed once, with every logged date under its day.
        for (let iso=plan.startDate, last=plan.endDate || shiftDay(plan.startDate,6); iso<=last; iso=shiftDay(iso,1)) {
          const day=weekdays[new Date(iso).getUTCDay()], workout=plan.workouts[day];
          if (!workout) continue;
          lines.push(`    ${plan.endDate ? `${dayTitle(day)} ${iso}` : `Every ${dayTitle(day)}`}: ${workout.muscleGroup}`);
          if (workout.warmup) lines.push(`      Warm-up: ${workout.warmup}`);
          if (workout.duration) lines.push(`      Estimated duration: ${workout.duration}`);
          workout.exercises.forEach((exercise,index)=>lines.push(`      ${index+1}. ${exerciseText(exercise)}`));
          if (workout.priority) lines.push(`      ${workout.priority}`);
          if (plan.endDate) addLog(iso, workout, "Logged");
          else for (const date of Object.keys(log).sort()) if (date >= plan.startDate && weekdays[new Date(date).getUTCDay()] === day) addLog(date, workout, `Logged ${date}`);
        }
        for (const note of plan.notes || []) lines.push(`    ${note}`);
      }
      for (const course of item.classes || []) {
        const classDays = [1, 2, 3, 4, 5, 6, 0].filter(day => course.days.includes(day)).map(day => dayTitle(weekdays[day])).join(", ");
        lines.push(`  Class: ${course.name}`);
        if (course.room) lines.push(`    Room: ${course.room}`);
        lines.push(`    Days: ${classDays}`, `    Starts: ${formatClassDate(course.startDate)}`, `    Final exam: ${formatExamDate(course)}`);
        for (const lesson of course.lessons || []) lines.push(`    Activity (${formatClassDate(lesson.date)}): ${lesson.title}`);
        if (course.students?.length) lines.push("    Students:", ...course.students.map((name, index) => `      ${index + 1}. ${name}`));
        for (const activity of course.activities || []) {
          lines.push(`    ${activity.title}${activity.date ? ` (${formatClassDate(activity.date)})` : ""}:`, ...course.students.map(name => `      ${name}: ${activity.marks[name] || "—"}`));
        }
      }
      lines.push("");
    }
  }
  if (routine.plates?.length) {
    lines.push("PLATES (cooked weights)");
    for (const plate of routine.plates) {
      lines.push(`${plate.title}${plate.total ? ` (${plate.total})` : ""}`, ...plate.parts.map(part => `- ${part.name}: ${part.amount}`));
    }
    lines.push("");
  }
  for (const group of routine.foodGroups || []) {
    lines.push(`SWAPS: ${group.title.toUpperCase()}`);
    if (group.note) lines.push(group.note);
    lines.push(...group.items.map(food => `- ${[food.name, food.amount, foodFacts(food)].filter(Boolean).join(" · ")}`), "");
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
// One week as plain text, Monday to Sunday: each day's activities in time order, with that day's workout.
const weekTextDate = new Intl.DateTimeFormat("en-US", {timeZone: "UTC", weekday: "long", month: "short", day: "numeric"});
function buildWeekText(routine, monday, trainingOnly = false) {
  const sunday = shiftDay(monday, 6);
  const range = `${formatClassDate(monday)} – ${formatClassDate(sunday)}`;
  const lines = [`MAXON AGENDA · ${trainingOnly ? "TRAINING · " : ""}WEEK OF ${range.toUpperCase()}`, `Times: ${routine.timezoneLabel}`, ""];
  const items = routine.sections.flatMap(section => section.items).filter(item => !item.nowOnly && (!trainingOnly || item.workouts || item.training)).sort((a, b) => a.start - b.start);
  const log = workoutLog();
  for (let offset = 0; offset < 7; offset++) {
    const iso = shiftDay(monday, offset), weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    lines.push(weekTextDate.format(new Date(`${iso}T00:00:00Z`)).toUpperCase());
    if (!trainingOnly && holidayName(routine, iso)) lines.push(`Holiday: ${holidayName(routine, iso)}`);
    if (!trainingOnly && routine.maidDays?.includes(iso)) lines.push("Maid comes");
    const start = lines.length;
    for (const item of items) {
      if (!item.days.includes(weekday)) continue;
      if (closedOnDate(item, iso)) { lines.push(`${item.title} closed`); continue; }
      if (offOnDate(item, iso, weekday)) continue;
      const selected = item.workouts && workoutForDate(item, iso);
      const workout = selected && progressWorkout(item, selected);
      const courses = (item.classes || []).filter(course => course.startDate <= iso && !(course.finalExamDate < iso) && course.days.includes(weekday));
      const extra = workout ? ` · ${workout.muscleGroup}` : courses.length ? ` · ${courses.map(course => course.room ? `${course.name} (${course.room})` : course.name).join(", ")}` : "";
      lines.push(`${routineTimeLabel(item)}  ${item.title}${extra}${item.optional || workout?.optional ? " (optional)" : ""}`);
      if (item.note) lines.push(`    ${item.note}`);
      if (item.training && trainingDone(item, iso, log)) lines.push("    Done");
      for (const course of courses) for (const lesson of course.lessons || []) if (lesson.date === iso) lines.push(`    Activity: ${lesson.title}`);
      if (selected?.status === "missing") lines.push("    No plan supplied for this week yet.");
      const done = selected?.status === "dated" && log[iso];
      workout?.exercises.forEach((exercise, index) => {
        lines.push(`    ${index + 1}. ${exercise.name}${[exercise.load, exercise.sets].some(Boolean) ? ` — ${[exercise.load, exercise.sets].filter(Boolean).join(" · ")}` : ""}`);
        const result = done && done.exercises?.[exercise.name];
        if (result) lines.push(`       Done: ${[result.load, result.reps, effortLabels[result.effort], result.note].filter(Boolean).join(" · ")}`);
      });
      if (done?.note) lines.push(`    Session note: ${done.note}`);
    }
    if (lines.length === start) lines.push(trainingOnly ? "Rest day" : "Nothing scheduled");
    lines.push("");
  }
  return lines.join("\r\n");
}
// The fitness report: what was logged in a week against its plan. Classes such as Muay Lao are listed as done or not marked.
function fitnessSessions(routine, monday, today, log = workoutLog()) {
  const sessions = [];
  for (const item of routine.sections.flatMap(section => section.items).filter(item => item.workouts)) {
    for (let offset = 0; offset < 7; offset++) {
      const iso = shiftDay(monday, offset);
      if (!item.days.includes(new Date(iso).getUTCDay())) continue;
      const selected = workoutForDate(item, iso);
      if (selected.status !== "dated" || !selected.workout) continue;
      const entry = log[iso], workout = progressWorkout(item, selected);
      const exercises = workout.exercises.map(exercise => {
        const result = entry?.exercises?.[exercise.name];
        return {exercise, result, done: !!(result?.load || result?.reps)};
      });
      const done = exercises.filter(row => row.done).length;
      const status = done ? "logged" : closedOnDate(item, iso) ? "closed" : iso > today ? "upcoming" : iso === today ? "today" : "missed";
      sessions.push({item, iso, name: workout.muscleGroup, exercises, done, status, note: entry?.note});
    }
  }
  return sessions.sort((a, b) => a.iso.localeCompare(b.iso));
}
function fitnessTotals(sessions) {
  const open = sessions.filter(session => session.status !== "closed"), sum = (list, value) => list.reduce((total, entry) => total + value(entry), 0);
  return {sessions: open.length, logged: open.filter(session => session.done).length, exercises: sum(open, session => session.exercises.length), done: sum(open, session => session.done)};
}
function buildFitnessReport(routine, monday, today = localCalendarDay(new Date()).iso) {
  const log = workoutLog(), sunday = shiftDay(monday, 6), dayLabel = iso => weekTextDate.format(new Date(iso));
  const sessions = fitnessSessions(routine, monday, today, log), totals = fitnessTotals(sessions);
  const lines = [`FITNESS REPORT · WEEK ${weekNumber(monday)}`, `${formatClassDate(monday)} – ${formatClassDate(sunday)}`];
  if (monday > today) lines.push("This week has not started yet.");
  else if (today <= sunday) lines.push(`Week in progress, as of ${dayLabel(today)}.`);
  lines.push("");
  const block = (title, rows) => { if (rows.length) lines.push(title, ...rows, ""); };
  if (!sessions.length) lines.push("No gym plan for this week.", "");
  else {
    const rows = sessions.flatMap(session => session.exercises), rated = effort => rows.filter(row => row.done && row.result.effort === effort).length;
    const summary = [`Gym sessions logged: ${totals.logged} of ${totals.sessions}`, `Exercises logged: ${totals.done} of ${totals.exercises}`];
    if (totals.done) summary.push(`Ratings: ${rated("easy")} Easy, ${rated("moderate")} Moderate, ${rows.filter(row => row.done && !effortLabels[row.result.effort]).length} not rated`);
    const before = fitnessTotals(fitnessSessions(routine, shiftDay(monday, -7), today, log));
    if (before.sessions) summary.push(`Week before: ${before.logged} of ${before.sessions} sessions, ${before.done} of ${before.exercises} exercises`);
    block("SUMMARY", summary);
    block("MISSED OR NOT LOGGED", sessions.flatMap(session => {
      if (session.status === "missed") return [`- ${dayLabel(session.iso)}: ${session.name} (whole session)`];
      const skipped = session.status === "logged" && session.iso < today ? session.exercises.filter(row => !row.done).map(row => row.exercise.name) : [];
      return skipped.length ? [`- ${dayLabel(session.iso)}: ${skipped.join(", ")}`] : [];
    }));
    const changes = [], increases = [];
    for (const session of sessions) for (const {exercise, result, done} of session.exercises) {
      if (!done) continue;
      const name = `${exercise.name} (${dayTitle(weekdays[new Date(session.iso).getUTCDay()]).slice(0, 3)})`;
      const last = parseLoad(exercise.last?.load), used = parseLoad(result.load);
      if (last && used) {
        if (!used.unit && !used.prefix) Object.assign(used, {prefix: last.prefix, unit: last.unit});
        if (used.unit === last.unit && used.prefix === last.prefix && used.value !== last.value) changes.push(`- ${name}: ${formatLoad(last)} to ${formatLoad(used)} (${stepText(last, used.value - last.value)})`);
      }
      const next = shiftDay(session.iso, 7), planned = workoutForDate(session.item, next).workout?.exercises.find(entry => entry.name === exercise.name);
      const increase = planned && progressExercise(session.item, next, planned, log, {}).increase;
      if (increase) increases.push(`- ${name}: ${formatLoad(increase)}, try ${raiseLoad(increase, stepsFor(increase)[1])}`);
    }
    block("WEIGHT CHANGES", changes);
    block("TIME TO INCREASE NEXT WEEK", increases);
    lines.push("SESSIONS", "");
    const states = {closed: "gym closed", upcoming: "coming up", today: "today, not logged yet", missed: "not logged"};
    for (const session of sessions) {
      lines.push(`${dayLabel(session.iso).toUpperCase()} · ${session.name} · ${states[session.status] || `${session.done} of ${session.exercises.length} done`}`);
      if (session.status === "logged") session.exercises.forEach(({exercise, result, done}, index) => {
        const target = [exercise.load, exercise.sets].filter(Boolean).join(" · ");
        const actual = done && [result.load, result.reps].filter(Boolean).join(" · ");
        lines.push(`  ${index + 1}. ${exercise.name}: ${done ? [actual, effortLabels[result.effort]].filter(Boolean).join(" · ") : "not done"}${target && actual !== target ? ` (target ${target})` : ""}`);
        if (result?.note) lines.push(`     Note: ${result.note}`);
      });
      if (session.note) lines.push(`  Session note: ${session.note}`);
      lines.push("");
    }
  }
  // Today counts only once it is marked; last night's screens are marked the morning after.
  const week = [0, 1, 2, 3, 4, 5, 6].map(offset => shiftDay(monday, offset));
  const marked = key => {
    const days = week.filter(iso => iso < today || log[iso]?.daily?.[key]);
    return days.length ? `${days.filter(iso => log[iso]?.daily?.[key]).length} of ${days.length} ${key === "food" ? "days" : "nights"}` : "nothing to count yet";
  };
  if (monday <= today) {
    const weighed = Object.keys(log).filter(iso => iso <= sunday && log[iso].daily?.weight).sort();
    const latest = weighed.findLast(iso => iso >= monday), earlier = weighed.findLast(iso => iso < monday);
    const change = latest && earlier ? Math.round((log[latest].daily.weight - log[earlier].daily.weight) * 10) / 10 : null;
    block("DAILY CHECK", [
      `Body weight: ${latest ? `${log[latest].daily.weight} kg` : "not logged"}${change === null ? "" : change ? ` (${change > 0 ? "+" : "−"}${Math.abs(change)} kg since ${formatClassDate(earlier)})` : ` (same as ${formatClassDate(earlier)})`}`,
      `Food on target: ${marked("food")}`,
      `Screens off on time: ${marked("screens")}`
    ]);
  }
  const classes = routine.sections.flatMap(section => section.items).filter(item => item.training).flatMap(item => [0, 1, 2, 3, 4, 5, 6].map(offset => shiftDay(monday, offset))
    .filter(iso => item.days.includes(new Date(iso).getUTCDay()) && !closedOnDate(item, iso)).map(iso => ({iso, title: item.title, done: trainingDone(item, iso, log)}))).sort((a, b) => a.iso.localeCompare(b.iso));
  block(`CLASSES: ${classes.filter(entry => entry.done).length} of ${classes.length} done`, classes.map(entry => `- ${dayLabel(entry.iso)}: ${entry.title} · ${entry.done ? "done" : entry.iso > today ? "coming up" : entry.iso === today ? "today, not marked yet" : "missed or not marked"}`));
  return lines.join("\r\n").trimEnd();
}
let weekTextMonday = null, weekTextReport = false;
function mondayOf(iso) { return shiftDay(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7)); }
function renderWeekText() {
  document.getElementById("week-text-range").textContent = `${formatClassDate(weekTextMonday)} – ${formatClassDate(shiftDay(weekTextMonday, 6))}`;
  document.getElementById("week-text-title").textContent = weekTextReport ? "Fitness report" : "Week as text";
  document.getElementById("week-text-filter").hidden = weekTextReport;
  document.getElementById("week-text-output").classList.toggle("is-report", weekTextReport);
  document.getElementById("week-text-report").textContent = weekTextReport ? "Week as text" : "Fitness report";
  document.getElementById("week-text-download").textContent = weekTextReport ? "Download report" : "Download week";
  document.getElementById("week-text-output").value = weekTextReport ? buildFitnessReport(loadedRoutine, weekTextMonday) : buildWeekText(loadedRoutine, weekTextMonday, document.getElementById("week-text-training").checked);
  document.getElementById("week-text-status").textContent = "";
}
// From the workout page the week follows the workout date and starts with training only.
function openWeekText(fromWorkout = false, report = false) {
  if (!scheduleReady || !loadedRoutine) return;
  weekTextMonday = mondayOf((fromWorkout && workoutDate) || displayedDay || localCalendarDay(new Date()).iso);
  document.getElementById("week-text-training").checked = fromWorkout;
  weekTextReport = report;
  // On a Sunday the workout page is already on next Monday; the report is about the week that is ending.
  const thisWeek = mondayOf(localCalendarDay(new Date()).iso);
  if (report && weekTextMonday > thisWeek) weekTextMonday = thisWeek;
  renderWeekText();
  document.getElementById("week-text-dialog").showModal();
}
function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], {type: "text/plain;charset=utf-8"}));
  const link = makeElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
downloadButton.addEventListener("click", () => openWeekText());
document.getElementById("workout-week-text").addEventListener("click", () => openWeekText(true));
document.getElementById("workout-report").addEventListener("click", () => openWeekText(true, true));
document.getElementById("week-text-report").addEventListener("click", () => { weekTextReport = !weekTextReport; renderWeekText(); });
document.getElementById("week-text-training").addEventListener("change", renderWeekText);
document.getElementById("week-text-previous").addEventListener("click", () => { weekTextMonday = shiftDay(weekTextMonday, -7); renderWeekText(); });
document.getElementById("week-text-next").addEventListener("click", () => { weekTextMonday = shiftDay(weekTextMonday, 7); renderWeekText(); });
document.getElementById("week-text-copy").addEventListener("click", async () => {
  const output = document.getElementById("week-text-output"), status = document.getElementById("week-text-status");
  try {
    await window.navigator.clipboard.writeText(output.value);
    status.textContent = "Copied.";
  } catch {
    // Without clipboard access, select the text so Ctrl+C or the phone's Copy works.
    output.focus?.();
    output.select?.();
    status.textContent = "Text selected. Press Ctrl+C (or tap Copy) to copy it.";
  }
});
document.getElementById("week-text-download").addEventListener("click", () => downloadText(document.getElementById("week-text-output").value, `maxon-${weekTextReport ? "fitness-report" : document.getElementById("week-text-training").checked ? "training" : "week"}-${weekTextMonday}.txt`));
document.getElementById("week-text-full").addEventListener("click", downloadRoutine);

async function loadRoutine() {
  try {
    // Locations, rosters and books stay out of the public repo: places.js, students.js and books.js are git-ignored and optional.
    const data = await readRoutine();
    let savedRosters = {};
    try { savedRosters = readSavedRosters(); } catch (error) { console.error("Could not read saved student edits", error); }
    // A roster saved in the browser wins, unless students.js marks its roster "updated" after that save.
    const fileRosters = data.students ?? window.routineStudents ?? {};
    const students = {...fileRosters};
    for (const [key, entry] of Object.entries(savedRosters)) {
      // A save is keyed "Class (room)"; students.js may list the same class without the room.
      const fileKey = Object.hasOwn(fileRosters, key) ? key : key.replace(/ \([^()]*\)$/, "");
      const fileEntry = Object.hasOwn(fileRosters, fileKey) ? fileRosters[fileKey] : undefined;
      const fileTime = (fileEntry && !Array.isArray(fileEntry) && Date.parse(fileEntry.updated)) || 0;
      if (fileEntry && (entry?.savedAt || 0) < fileTime) {
        if (fileKey !== key) delete students[key];
        continue;
      }
      // Keep the browser's names and marks, and add activities that only students.js has.
      const savedActivities = Array.isArray(entry?.activities) ? entry.activities : [];
      const titles = new Set(savedActivities.map(activity => activity?.title));
      const added = (Array.isArray(fileEntry?.activities) ? fileEntry.activities : [])
        .filter(activity => !titles.has(activity.title))
        .map(activity => ({title: activity.title, date: activity.date, marks: {}}));
      students[key] = added.length ? {...entry, activities: [...savedActivities, ...added]} : entry;
    }
    const routine = normalizeRoutine({...data, places: data.places ?? window.routinePlaces, students, books: data.books ?? window.routineBooks});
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
