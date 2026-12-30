<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<Modal id="weight-dialog" class="weight-dialog" title="Logging your weight" bind:open>
	<div class="weight-help-body">
		<h3>Weigh yourself</h3>
		<ul>
			<li>In the morning, after the toilet and before food or coffee.</li>
			<li>Same scale, similar clothing.</li>
			<li>At least 3 or 4 mornings a week. Missing a day is fine.</li>
		</ul>
		<h3>Log it</h3>
		<ul>
			<li>Type your weight in kg, for example 80.5, and tap Save.</li>
			<li>It saves to the day you are viewing. Go back a day to fill in one you missed.</li>
			<li>To remove a weight, clear the field and tap Save.</li>
		</ul>
		<h3>Read it</h3>
		<ul>
			<li>Ignore single-day jumps. Water, salt and a late dinner can move you by a kilo.</li>
			<li>Judge the trend over 2 to 3 weeks.</li>
			<li>The Fitness report compares your latest weight of the week with the last one before that week.</li>
		</ul>
	</div>
</Modal>
