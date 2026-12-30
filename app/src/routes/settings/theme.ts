// The choice is saved on this device and applied before first paint by the snippet in app.html.
export const themes = {
	win98: { color: '#008080', title: 'Windows 98', note: 'Teal desktop, grey windows' },
	kingdom: { color: '#0b1226', title: 'Kingdom', note: 'Blue and gold, parchment and stone' },
	'lock-in': { color: '#333735', title: 'Lock In', note: 'Dark concrete, steel and blue' }
};
export type Theme = keyof typeof themes;

export function currentTheme(): Theme {
	const name = document.documentElement.dataset.theme;
	return name && Object.hasOwn(themes, name) ? (name as Theme) : 'win98';
}
export function colorBrowserBar() {
	document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', themes[currentTheme()].color);
}
export function applyTheme(name: Theme) {
	const { dataset } = document.documentElement;
	if (name === 'win98') delete dataset.theme; else dataset.theme = name;
	colorBrowserBar();
	try { localStorage.setItem('agenda-theme', name); } catch { /* it still applies until the page closes */ }
}
