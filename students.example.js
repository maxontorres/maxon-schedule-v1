// Copy this file to students.js (git-ignored) and fill in your own rosters.
// Keys are class names exactly as they appear in schedule.json.
// When one class runs in several rooms, "Class name (room)" narrows a roster to that room.
// A roster is a list of names, or {students, activities} to track work: each activity or homework
// becomes a column in the class window, with an optional date and a short mark per student.
// Rosters only appear where students.js exists, so the public site shows none.
window.routineStudents = {
  "Class name": [
    "Student One",
    "Student Two"
  ],
  "Other class (101)": {
    "students": ["Student One", "Student Two"],
    "activities": [
      {"title": "Homework 1", "date": "2027-01-10", "marks": {"Student One": "✓", "Student Two": "Late"}},
      {"title": "Speaking quiz", "marks": {"Student One": "8/10"}}
    ]
  }
};
