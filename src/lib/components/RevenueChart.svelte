<script lang="ts">
	import { formatMoney, currencyDigits } from '#lib/money.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Point = { date: string; label: string; amountMinor: number };
	type Props = { points: Point[]; currency: string; locale: string };

	let { points, currency, locale }: Props = $props();

	const CHART_HEIGHT = 200;
	const MAX_X_LABELS = 7;

	const money = (minor: number) => formatMoney(minor, currency, locale);
	const total = $derived(points.reduce((sum, point) => sum + point.amountMinor, 0));

	/** Rounds up to 1, 2 or 5 times a power of ten, for clean axis ticks. */
	function niceCeiling(value: number): number {
		const magnitude = 10 ** Math.floor(Math.log10(value));
		const step = [1, 2, 5, 10].find((option) => option * magnitude >= value) ?? 10;
		return step * magnitude;
	}

	const peak = $derived(Math.max(...points.map((point) => point.amountMinor), 1));
	const scale = $derived(niceCeiling(peak));

	const axisFormat = $derived(
		new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact' })
	);
	const ticks = $derived(
		[0, 0.5, 1].map((share) => ({
			share,
			label: axisFormat.format((scale * share) / 10 ** currencyDigits(currency))
		}))
	);

	const labelEvery = $derived(Math.max(Math.ceil(points.length / MAX_X_LABELS), 1));
</script>

<figure>
	<div class="flex gap-2" role="img" aria-label={m.reports_chart_summary({ total: money(total) })}>
		<div class="relative w-14 shrink-0" style:height="{CHART_HEIGHT}px" aria-hidden="true">
			{#each ticks as tick (tick.share)}
				<span
					class="absolute right-0 -translate-y-1/2 text-xs text-neutral-700"
					style:bottom="{tick.share * CHART_HEIGHT}px"
					style:transform="translateY(50%)"
				>
					{tick.label}
				</span>
			{/each}
		</div>

		<div class="min-w-0 flex-1">
			<div class="relative" style:height="{CHART_HEIGHT}px">
				{#each ticks as tick (tick.share)}
					<div
						class="absolute inset-x-0 border-t border-neutral-200"
						style:bottom="{tick.share * CHART_HEIGHT}px"
					></div>
				{/each}

				<div class="absolute inset-0 flex items-end gap-0.5">
					{#each points as point, index (point.date)}
						<!-- The whole column is the hover target, so small bars are easy to hit. -->
						<div class="group relative flex h-full min-w-0 flex-1 items-end justify-center">
							<div
								class="w-full max-w-6 rounded-t bg-accent-600 group-hover:bg-accent-800"
								style:height="{(point.amountMinor / scale) * CHART_HEIGHT}px"
							></div>
							<div
								class={[
									'pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded bg-neutral-900 px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block',
									index < points.length / 2 ? 'left-0' : 'right-0'
								]}
							>
								{point.label}: {money(point.amountMinor)}
							</div>
						</div>
					{/each}
				</div>
			</div>

			<div class="mt-1 flex gap-0.5" aria-hidden="true">
				{#each points as point, index (point.date)}
					<div class="relative h-4 min-w-0 flex-1">
						{#if index % labelEvery === 0}
							<span class="absolute left-0 text-xs whitespace-nowrap text-neutral-700">
								{point.label}
							</span>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	</div>

	<details class="mt-3 text-sm">
		<summary class="link inline-block min-h-10 cursor-pointer py-2">
			{m.reports_view_table()}
		</summary>
		<div class="overflow-x-auto">
			<table class="data-table">
				<thead>
					<tr>
						<th scope="col">{m.reports_period()}</th>
						<th scope="col">{m.reports_revenue()}</th>
					</tr>
				</thead>
				<tbody>
					{#each points as point (point.date)}
						<tr>
							<td>{point.label}</td>
							<td>{money(point.amountMinor)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</figure>
