<script lang="ts">
	// The emoji has its own span so a theme can swap it for a drawn icon.
	let { kind, emoji, label }: { kind: string; emoji: string; label: string } = $props();
</script>

<span><span class="glyph glyph--{kind}" aria-hidden="true">{`${emoji} `}</span>{label}</span>
