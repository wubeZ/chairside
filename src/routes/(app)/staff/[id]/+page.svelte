<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import OpeningHoursEditor from '#lib/components/OpeningHoursEditor.svelte';
	import StaffProfileForm from '#lib/components/StaffProfileForm.svelte';
	import { formatDateRange } from '#lib/dates.ts';
	import { keepValues } from '#lib/forms.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const person = $derived(data.person);
	const locale = $derived(data.company.locale);

	// Inactive locations only appear for someone still assigned to them.
	const locationRows = $derived(
		data.allLocations
			.map((location) => ({
				location,
				assignment: data.hours.find((row) => row.locationId === location.id)
			}))
			.filter(({ location, assignment }) => location.isActive || assignment)
	);
</script>

<svelte:head>
	<title>{m.staff_edit_title({ name: person.name })} - {m.app_name()}</title>
</svelte:head>

<p class="mb-2 text-sm">
	<a class="link" href={resolve('/(app)/staff')}>{m.staff_title()}</a>
</p>
<h1 class="page-title mb-6">{m.staff_edit_title({ name: person.name })}</h1>

<div class="max-w-3xl space-y-10">
	<section aria-labelledby="profile-heading">
		<h2 id="profile-heading" class="section-title mb-3">{m.staff_profile()}</h2>
		<div class="mb-3 max-w-lg">
			<FormMessage
				kind="success"
				message={form?.section === 'profile' && form.saved ? m.common_saved() : undefined}
			/>
		</div>
		<StaffProfileForm
			action="?/saveProfile"
			submitLabel={m.common_save()}
			initial={person}
			values={form?.section === 'profile' ? form.values : undefined}
			errors={form?.section === 'profile' ? form.errors : undefined}
		/>
	</section>

	<section aria-labelledby="services-heading">
		<h2 id="services-heading" class="section-title mb-3">{m.staff_services_title()}</h2>
		{#if data.services.length === 0}
			<p class="text-sm text-neutral-700">{m.staff_services_none()}</p>
			<a class="link mt-1 inline-block text-sm" href={resolve('/(app)/services')}>
				{m.nav_services()}
			</a>
		{:else}
			<form method="POST" action="?/saveServices" use:enhance={keepValues} class="space-y-3">
				<FormMessage
					kind="success"
					message={form?.section === 'services' && form.saved ? m.common_saved() : undefined}
				/>
				<fieldset>
					<legend class="sr-only">{m.staff_services_legend({ name: person.name })}</legend>
					<ul class="grid gap-1 sm:grid-cols-2">
						{#each data.services as service (service.id)}
							<li>
								<label class="flex min-h-10 items-center gap-2 text-sm">
									<input
										type="checkbox"
										name="serviceId"
										value={service.id}
										checked={data.serviceIds.includes(service.id)}
										class="size-5 rounded border-neutral-400 text-accent-700 focus:ring-accent-700"
									/>
									{service.isActive
										? service.name
										: m.staff_service_inactive({ name: service.name })}
								</label>
							</li>
						{/each}
					</ul>
				</fieldset>
				<button type="submit" class="btn btn-primary">{m.staff_services_save()}</button>
			</form>
		{/if}
	</section>

	<section aria-labelledby="hours-heading">
		<h2 id="hours-heading" class="section-title mb-3">{m.staff_hours_title()}</h2>
		<div class="space-y-4">
			{#each locationRows as { location, assignment } (location.id)}
				<div
					class="rounded-md border border-neutral-200 p-4"
					role="group"
					aria-label={location.name}
				>
					<h3 class="font-medium">{location.name}</h3>
					{#if !location.isActive}
						<p class="text-sm text-neutral-600">{m.staff_hours_location_inactive()}</p>
					{/if}

					{#if assignment}
						<form
							method="POST"
							action="?/saveHours"
							use:enhance={keepValues}
							class="mt-3 space-y-3"
						>
							<input type="hidden" name="locationId" value={location.id} />
							<FormMessage
								kind="success"
								message={form?.section === 'hours' && form.locationId === location.id && form.saved
									? m.common_saved()
									: undefined}
							/>
							<OpeningHoursEditor
								hours={assignment.hours}
								{locale}
								legend={m.staff_hours_legend({ location: location.name })}
								error={form?.section === 'hours' && form.locationId === location.id
									? form.hoursError
									: undefined}
							/>
							<button type="submit" class="btn btn-primary">
								{m.staff_hours_save({ location: location.name })}
							</button>
						</form>
						<form
							method="POST"
							action="?/removeLocation"
							class="mt-2"
							use:enhance={({ cancel }) => {
								const text = m.staff_hours_remove_confirm({
									name: person.name,
									location: location.name
								});
								if (!confirm(text)) cancel();
							}}
						>
							<input type="hidden" name="locationId" value={location.id} />
							<button type="submit" class="btn btn-secondary">
								{m.staff_hours_remove({ location: location.name })}
							</button>
						</form>
					{:else}
						<p class="mt-1 text-sm text-neutral-700">
							{m.staff_not_at_location({ location: location.name })}
						</p>
						<form method="POST" action="?/addLocation" use:enhance class="mt-2">
							<input type="hidden" name="locationId" value={location.id} />
							<button type="submit" class="btn btn-secondary">
								{m.staff_hours_add({ location: location.name })}
							</button>
						</form>
					{/if}
				</div>
			{/each}
		</div>
	</section>

	<section aria-labelledby="time-off-heading">
		<h2 id="time-off-heading" class="section-title mb-3">{m.time_off_title()}</h2>

		{#if data.timeOff.length === 0}
			<p class="text-sm text-neutral-700">{m.time_off_none()}</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.time_off_dates()}</th>
							<th scope="col">{m.time_off_note()}</th>
							<th scope="col">{m.common_actions()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.timeOff as entry (entry.id)}
							{@const dates = formatDateRange(entry.startDate, entry.endDate, locale)}
							<tr>
								<td>{dates}</td>
								<td>{entry.note}</td>
								<td>
									<form method="POST" action="?/removeTimeOff" use:enhance>
										<input type="hidden" name="id" value={entry.id} />
										<button
											type="submit"
											class="btn btn-secondary"
											aria-label={m.time_off_remove_named({ dates })}
										>
											{m.time_off_remove()}
										</button>
									</form>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		<form method="POST" action="?/addTimeOff" use:enhance class="mt-4 max-w-lg space-y-3">
			<div class="grid gap-3 sm:grid-cols-2">
				<Field
					label={m.time_off_start()}
					name="startDate"
					type="date"
					required
					value={form?.section === 'timeOff' ? form.values?.startDate : ''}
					error={form?.section === 'timeOff' ? form.errors?.startDate : undefined}
				/>
				<Field
					label={m.time_off_end()}
					name="endDate"
					type="date"
					required
					value={form?.section === 'timeOff' ? form.values?.endDate : ''}
					error={form?.section === 'timeOff' ? form.errors?.endDate : undefined}
				/>
			</div>
			<Field
				label={m.time_off_note()}
				name="note"
				value={form?.section === 'timeOff' ? form.values?.note : ''}
				error={form?.section === 'timeOff' ? form.errors?.note : undefined}
			/>
			<button type="submit" class="btn btn-primary">{m.time_off_add()}</button>
		</form>
	</section>

	<FormMessage kind="error" message={form?.section === 'status' ? form.statusError : undefined} />
	<form
		method="POST"
		action="?/setActive"
		class="border-t border-neutral-200 pt-4"
		use:enhance={({ cancel }) => {
			if (person.isActive && !confirm(m.staff_deactivate_confirm({ name: person.name }))) {
				cancel();
			}
		}}
	>
		<input type="hidden" name="isActive" value={person.isActive ? 'false' : 'true'} />
		<button type="submit" class={person.isActive ? 'btn btn-danger' : 'btn btn-secondary'}>
			{person.isActive ? m.staff_deactivate() : m.staff_reactivate()}
		</button>
	</form>
</div>
