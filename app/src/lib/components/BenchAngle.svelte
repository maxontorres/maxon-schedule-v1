<script lang="ts">
	// Side view of the bench: the seat, the backrest and its angle from the floor.
	let { angle }: { angle: number } = $props();

	const hinge = { x: 42, y: 62 };
	function at(degrees: number, length: number) {
		const radians = (degrees * Math.PI) / 180;
		return { x: +(hinge.x + length * Math.cos(radians)).toFixed(1), y: +(hinge.y - length * Math.sin(radians)).toFixed(1) };
	}
	const top = $derived(at(angle, 58));
	const arc = $derived(at(angle, 22));
	const label = $derived(at(angle / 2, 29));
</script>

<span class="bench-angle">
	<svg viewBox="0 0 100 70" width="100" height="70" aria-hidden="true">
		<path class="bench-angle-guide" d="M{hinge.x} {hinge.y}H96" />
		<path class="bench-angle-arc" d="M{hinge.x + 22} {hinge.y}A22 22 0 0 0 {arc.x} {arc.y}" />
		<path class="bench-angle-bench" d="M8 {hinge.y}H{hinge.x}L{top.x} {top.y}" />
		<text x={label.x} y={label.y + 3}>{angle}°</text>
	</svg>
	<span>Set the backrest to {angle}° from the floor.</span>
</span>
