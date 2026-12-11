<script lang="ts">
	import { encode } from 'uqr';

	type Props = { value: string; label: string };

	let { value, label }: Props = $props();

	// Drawn as inline SVG, so no image source has to be allowed by the content security policy.
	const qr = $derived(encode(value, { ecc: 'M', border: 3 }));
	const path = $derived(
		qr.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
	);
</script>

<!-- Scanners need dark squares on a light background, so these colours stay the same in dark mode. -->
<svg
	role="img"
	aria-label={label}
	viewBox="0 0 {qr.size} {qr.size}"
	shape-rendering="crispEdges"
	class="size-44 rounded-lg"
>
	<rect width={qr.size} height={qr.size} fill="#ffffff" />
	<path d={path} fill="#000000" />
</svg>
