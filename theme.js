// Theme settings: the choice is saved on this device and applied before first paint by the snippet in <head>.
(() => {
  const themes = {
    win98: {color: "#008080"},
    kingdom: {color: "#0b1226"},
    "lock-in": {color: "#333735"}
  };
  const key = "agenda-theme";
  const root = document.documentElement;
  const dialog = document.getElementById("settings-dialog");
  const openButton = document.getElementById("open-settings");
  const meta = document.querySelector('meta[name="theme-color"]');
  const current = () => themes[root.dataset.theme] ? root.dataset.theme : "win98";
  // Lock In folds the workout notes so the exercises come sooner; the other themes always show them.
  const notes = document.getElementById("workout-more");
  const foldNotes = () => { if (notes) notes.open = current() !== "lock-in"; };
  function applyTheme(name) {
    if (!themes[name]) name = "win98";
    if (name === "win98") delete root.dataset.theme; else root.dataset.theme = name;
    if (meta) meta.content = themes[name].color;
    foldNotes();
    try { localStorage.setItem(key, name); } catch {}
  }
  if (meta) meta.content = themes[current()].color;
  foldNotes();
  if (!dialog || !openButton) return;
  openButton.addEventListener("click", () => {
    const choice = dialog.querySelector(`input[name="theme"][value="${current()}"]`);
    if (choice) choice.checked = true;
    dialog.showModal();
  });
  dialog.addEventListener("change", event => {
    if (event.target.name === "theme") applyTheme(event.target.value);
  });
})();
