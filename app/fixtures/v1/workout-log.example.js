// Copy this file to workout-log.js (git-ignored) to keep a workout history outside the browser.
// "Download log backup" on the workout page writes this file for you.
// Keys are training dates; exercise names match schedule.json exactly. Every field is optional; effort is easy or moderate.
// A session saved in the browser wins over this file unless "updated" is later than that save.
window.routineWorkoutLog = {
  "2026-12-28": {
    "note": "Felt strong.",
    "exercises": {
      "EZ-Bar Biceps Curl": {"load": "10 kg/side", "reps": "8, 8, 7", "effort": "moderate"},
      "Farmer's Carry": {"load": "20 kg/hand", "reps": "2 × 40 s", "note": "Grip gave out early"}
    }
  }
};
