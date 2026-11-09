<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { ExternalLink, MapPin, Search, X } from '@lucide/svelte';
	import type { Map as LeafletMap, Marker } from 'leaflet';
	import 'leaflet/dist/leaflet.css';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		latitude: number | null;
		longitude: number | null;
		/** The address field's current text, used by "Find address on map". */
		address: string;
		error?: string;
	};

	let { latitude = $bindable(), longitude = $bindable(), address, error }: Props = $props();

	const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
	const ATTRIBUTION =
		'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

	// Nothing is requested from OpenStreetMap until the owner opens the map.
	let open = $state(false);
	let message = $state('');
	let container = $state<HTMLDivElement>();
	let map: LeafletMap | undefined;
	let marker: Marker | undefined;
	let leaflet: typeof import('leaflet') | undefined;
	let resizeObserver: ResizeObserver | undefined;

	const hasPin = $derived(latitude !== null && longitude !== null);
	const directionsHref = $derived(
		hasPin ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}` : undefined
	);

	function placePin(lat: number, lng: number) {
		latitude = Math.round(lat * 1e6) / 1e6;
		longitude = Math.round(lng * 1e6) / 1e6;
		message = m.map_pin_set();
		if (!map || !leaflet) return;

		if (marker) {
			marker.setLatLng([lat, lng]);
		} else {
			marker = leaflet
				.marker([lat, lng], {
					draggable: true,
					keyboard: false,
					// A styled dot rather than Leaflet's image icon, which bundlers often break.
					icon: leaflet.divIcon({
						className: '',
						html: '<span class="block size-5 rounded-full border-[3px] border-white bg-danger-solid shadow-md"></span>',
						iconSize: [20, 20],
						iconAnchor: [10, 10]
					})
				})
				.addTo(map);
			marker.on('dragend', () => {
				const position = marker?.getLatLng();
				if (position) placePin(position.lat, position.lng);
			});
		}
	}

	async function showMap() {
		open = true;
		await tick();
		leaflet = (await import('leaflet')).default;
		if (!container) return;

		const start: [number, number] = hasPin ? [latitude as number, longitude as number] : [20, 0];
		map = leaflet.map(container).setView(start, hasPin ? 16 : 2);
		leaflet
			.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION, className: 'map-tiles' })
			.addTo(map);
		map.on('click', (event) => placePin(event.latlng.lat, event.latlng.lng));
		// Leaflet measures its box once at start, so it would load tiles for only part of the map
		// if the layout settles afterwards. Re-measure whenever the box changes size.
		resizeObserver = new ResizeObserver(() => map?.invalidateSize());
		resizeObserver.observe(container);
		if (hasPin) placePin(latitude as number, longitude as number);
		message = '';
	}

	/** One search per click, sent from the browser, which is within Nominatim's usage policy. */
	async function findAddress() {
		const query = address.trim();
		if (!query) return;
		if (!map) await showMap();

		try {
			const response = await fetch(
				`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
			);
			const [result] = (await response.json()) as { lat: string; lon: string }[];
			if (!result) {
				message = m.map_not_found();
				return;
			}
			placePin(Number(result.lat), Number(result.lon));
			map?.setView([Number(result.lat), Number(result.lon)], 17);
		} catch {
			message = m.map_lookup_failed();
		}
	}

	function removePin() {
		latitude = null;
		longitude = null;
		marker?.remove();
		marker = undefined;
		message = m.map_no_pin();
	}

	onDestroy(() => {
		resizeObserver?.disconnect();
		map?.remove();
	});
</script>

<fieldset class="space-y-3" aria-describedby={error ? 'location-map-error' : undefined}>
	<legend class="label">{m.map_label()}</legend>
	<p class="text-xs text-fg-muted">{m.map_intro()}</p>

	<div class="flex flex-wrap gap-2">
		{#if !open}
			<button type="button" class="btn btn-secondary btn-sm" onclick={showMap}>
				<MapPin class="size-4" aria-hidden="true" />
				{m.map_show()}
			</button>
		{/if}
		<button
			type="button"
			class="btn btn-secondary btn-sm"
			onclick={findAddress}
			disabled={!address.trim()}
		>
			<Search class="size-4" aria-hidden="true" />
			{m.map_find_address()}
		</button>
		{#if hasPin}
			<button type="button" class="btn btn-ghost btn-sm" onclick={removePin}>
				<X class="size-4" aria-hidden="true" />
				{m.map_remove_pin()}
			</button>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- an external site -->
			<a
				class="btn btn-ghost btn-sm"
				href={directionsHref}
				target="_blank"
				rel="noopener noreferrer"
			>
				<ExternalLink class="size-4" aria-hidden="true" />
				{m.map_open_directions()}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
	</div>

	{#if open}
		<p class="text-xs text-fg-muted">{m.map_instructions()}</p>
		<div
			bind:this={container}
			class="location-map h-72 overflow-hidden rounded-lg border border-border"
			role="application"
			aria-label={m.map_aria()}
		></div>
	{/if}

	<p class="text-sm text-fg-muted" role="status">{message}</p>
	{#if error}
		<p id="location-map-error" role="alert" class="text-sm text-danger">{error}</p>
	{/if}
</fieldset>
