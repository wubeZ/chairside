<script lang="ts">
	import { DAYS, dayName, type OpeningHours } from '#lib/opening-hours.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { hours: OpeningHours; locale: string; legend?: string; error?: string };

	let { hours, locale, legend = m.location_hours(), error }: Props = $props();

	const id = $props.id();
</script>

<fieldset aria-describedby={error ? `${id}-error` : undefined}>
	<legend class="text-sm font-medium text-neutral-800">{legend}</legend>
	{#if error}
		<p id="{id}-error" class="mt-1 text-sm text-red-800">{error}</p>
	{/if}
	<div class="mt-2 overflow-x-auto">
		<table class="data-table">
			<thead>
				<tr>
					<th scope="col">{m.location_hours_day()}</th>
					<th scope="col">{m.location_hours_is_open()}</th>
					<th scope="col">{m.location_hours_opens()}</th>
					<th scope="col">{m.location_hours_closes()}</th>
				</tr>
			</thead>
			<tbody>
				{#each DAYS as day (day)}
					{@const name = dayName(day, locale)}
					<tr>
						<th scope="row" class="font-normal">{name}</th>
						<td>
							<input
								type="checkbox"
								name="{day}_isOpen"
								checked={hours[day] !== null}
								aria-label={m.location_hours_is_open_day({ day: name })}
								class="size-5 rounded border-neutral-400 text-accent-700 focus:ring-accent-700"
							/>
						</td>
						<td>
							<input
								type="time"
								name="{day}_open"
								value={hours[day]?.open ?? '09:00'}
								aria-label={m.location_hours_opens_day({ day: name })}
								class="min-h-10 rounded-md border-neutral-400 focus:border-accent-700 focus:ring-accent-700"
							/>
						</td>
						<td>
							<input
								type="time"
								name="{day}_close"
								value={hours[day]?.close ?? '18:00'}
								aria-label={m.location_hours_closes_day({ day: name })}
								class="min-h-10 rounded-md border-neutral-400 focus:border-accent-700 focus:ring-accent-700"
							/>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</fieldset>
