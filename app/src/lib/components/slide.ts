// Slides elements open or closed. Returns null when nothing should move.
export function slide(elements: HTMLElement[], opening: boolean): Promise<unknown> | null {
	const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
	if (reduce || !elements.length || !elements[0].animate) return null;
	return Promise.all(elements.map((element) => {
		const style = getComputedStyle(element);
		const open = { height: `${element.offsetHeight}px`, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, marginTop: style.marginTop, opacity: 1 };
		const closed = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', opacity: 0 };
		element.style.overflow = 'hidden';
		const animation = element.animate(opening ? [closed, open] : [open, closed], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
		return animation.finished.catch(() => {}).finally(() => { element.style.overflow = ''; });
	}));
}
