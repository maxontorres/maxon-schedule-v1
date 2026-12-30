<script lang="ts">
	import { onDestroy } from 'svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { fileError } from '#lib/components/file-error.ts';
	import { bookUrl } from '#lib/data/books.ts';
	import type { Course } from '#lib/types.ts';

	let open = $state(false);
	let course = $state.raw<Course | null>(null);
	let index = $state(-1), message = $state('');
	let player: HTMLAudioElement, seek: HTMLElement;
	let playing = $state(false), hasTrack = $state(false), time = $state(0), duration = $state(0);
	let request = 0, frame = 0, dragging = false;

	const cds = $derived.by(() => {
		let position = 0;
		return (course?.book?.audio ?? []).map((cd) => ({ title: cd.title, tracks: cd.tracks.map((track) => ({ ...track, cd: cd.title, index: position++ })) }));
	});
	const queue = $derived(cds.flatMap((cd) => cd.tracks));
	const fraction = $derived(duration > 0 ? Math.min(1, time / duration) : 0);

	function trackLabel(path: string) {
		const number = path.match(/(\d+)\.[a-z0-9]+$/i);
		return number ? `Track ${Number(number[1])}` : path.split('/').pop()!;
	}
	const pageLabel = (page: string) => `${/[–-]/.test(page) ? 'pp.' : 'p.'} ${page}`;
	function clockText(seconds: number) {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const whole = Math.floor(seconds);
		return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
	}

	function unload() {
		request++;
		player.pause();
		player.removeAttribute('src');
		player.load();
		sync();
	}
	export function show(next: Course) {
		if (course?.id !== next.id) {
			unload();
			index = -1;
			message = 'Choose a track to play.';
		}
		course = next;
		open = true;
	}
	async function play(position: number) {
		const track = queue[position];
		if (!track) return;
		unload();
		const mine = request;
		index = position;
		message = `Now playing: ${track.cd} · ${trackLabel(track.file)}${track.page ? ` · Book ${pageLabel(track.page)}` : ''}`;
		try {
			const url = await bookUrl(track.file);
			if (mine !== request) return;
			player.src = url;
			sync();
			// A phone may refuse to start by itself after the wait; the Play button still works then.
			player.play().catch(() => {});
		} catch (error) { if (mine === request) failed(fileError(error)); }
	}
	function failed(reason = fileError(null)) {
		if (index < 0) return;
		unload();
		message = reason;
	}
	// Closing the window stops the sound, also of a track that is still loading.
	function closed() {
		if (hasTrack) player.pause();
		else request++;
	}

	function render() {
		time = player.currentTime || 0;
		duration = player.duration > 0 ? player.duration : 0;
	}
	// While playing, redraw every frame so the bar moves smoothly instead of in jumps.
	function loop() { render(); frame = player.paused ? 0 : requestAnimationFrame(loop); }
	function sync() {
		playing = !player.paused;
		hasTrack = !!player.getAttribute('src');
		if (playing && !frame) frame = requestAnimationFrame(loop);
		render();
	}
	onDestroy(() => { request++; cancelAnimationFrame(frame); });

	function step(delta: number) {
		if (hasTrack) player.currentTime = Math.min(Math.max(0, player.currentTime + delta), player.duration || 0);
		render();
	}
	function toggle() {
		if (!hasTrack) { play(Math.max(0, index)); return; }
		if (player.paused) player.play().catch(() => {}); else player.pause();
	}
	// Previous restarts the track first if it has been playing for a few seconds.
	function previous() {
		if (hasTrack && player.currentTime > 3) { player.currentTime = 0; render(); } else play(index - 1);
	}
	function seekTo(event: PointerEvent) {
		const box = seek.getBoundingClientRect();
		if (player.duration > 0) player.currentTime = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * player.duration;
		render();
	}
	function onpointerdown(event: PointerEvent) {
		if (!(player.duration > 0)) return;
		dragging = true;
		seek.setPointerCapture(event.pointerId);
		seekTo(event);
	}
	function endDrag() { dragging = false; }
	function onkeydown(event: KeyboardEvent) {
		const moves: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5, PageDown: -10, PageUp: 10, Home: -Infinity, End: Infinity };
		if (!(event.key in moves)) return;
		step(moves[event.key]);
		event.preventDefault();
	}
</script>

<Modal id="audio-dialog" class="audio-dialog" title={course ? `${course.name} · Audio` : 'Audio'} bind:open onclose={closed}>
	<div class="students-body">
		<p id="audio-now" class="audio-now" role="status">{message}</p>
		<audio id="audio-player" preload="metadata" bind:this={player} onplay={sync} onpause={sync} onemptied={sync} onloadedmetadata={sync} ondurationchange={sync} ontimeupdate={sync} onseeked={sync}
			onended={() => { sync(); play(index + 1); }} onerror={() => { if (hasTrack) failed(); }}></audio>
		<div id="audio-deck" class={['audio-deck', !hasTrack && 'is-empty']}>
			<div class="audio-buttons">
				<button type="button" id="audio-prev" class="audio-control" aria-label="Previous track" title="Previous track" onclick={previous}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h2v10H3zM13 3v10L6 8z" /></svg></button>
				<button type="button" id="audio-back" class="audio-control" aria-label="Back 10 seconds" title="Back 10 seconds" onclick={() => step(-10)}>−10s</button>
				<button type="button" id="audio-toggle" class={['audio-control audio-toggle', playing && 'is-playing']} aria-label={playing ? 'Pause' : 'Play'} title="Play / pause" onclick={toggle}><svg class="audio-icon-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2v12l10-6z" /></svg><svg class="audio-icon-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z" /></svg></button>
				<button type="button" id="audio-forward" class="audio-control" aria-label="Forward 10 seconds" title="Forward 10 seconds" onclick={() => step(10)}>+10s</button>
				<button type="button" id="audio-next" class="audio-control" aria-label="Next track" title="Next track" onclick={() => play(index + 1)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 3h2v10h-2zM3 3v10l7-5z" /></svg></button>
			</div>
			<div id="audio-seek" class="audio-seek" role="slider" tabindex="0" aria-label="Position in track" aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)} aria-valuetext="{clockText(time)} of {clockText(duration)}" style:--pos={fraction}
				bind:this={seek} {onpointerdown} onpointermove={(event) => { if (dragging) seekTo(event); }} onpointerup={endDrag} onpointercancel={endDrag} {onkeydown}><span id="audio-fill" class="audio-fill"></span><span class="audio-thumb" aria-hidden="true"></span></div>
			<div class="audio-times"><span id="audio-elapsed">{clockText(time)}</span><span id="audio-total">{clockText(duration)}</span></div>
		</div>
		<div id="audio-cds">
			{#each cds as cd}
				<section class="audio-cd">
					<h3>{cd.title} · {cd.tracks.length} tracks</h3>
					<div class="audio-tracks">
						{#each cd.tracks as track (track.index)}
							{const label = $derived(trackLabel(track.file))}
							<button type="button" class="audio-track" title="{label}{track.page ? ` · Book ${pageLabel(track.page)}` : ''}" aria-label="{cd.title}, {label}{track.page ? `, book ${pageLabel(track.page)}` : ''}" aria-pressed={track.index === index} onclick={() => play(track.index)}><strong>{label.replace('Track ', '')}</strong><small>{track.page ? pageLabel(track.page) : '—'}</small></button>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	</div>
</Modal>
