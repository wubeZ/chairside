<script lang="ts">
	import { CalendarOff, CircleAlert, MapPin, Plus, Trash2, UserX, UserCheck } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import OpeningHoursEditor from '#lib/components/OpeningHoursEditor.svelte';
	import StaffProfileForm from '#lib/components/StaffProfileForm.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { formatTimeOff } from '#lib/dates.ts';
	import { keepValues } from '#lib/forms.ts';
	import { ask } from '#lib/confirm.svelte.ts';
	import { showToast } from '#lib/toast.svelte.ts';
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

	// Someone can be booked once they work somewhere and do at least one service.
	const missingLocation = $derived(data.hours.length === 0);
	const missingServices = $derived(data.serviceIds.length === 0);

	// Straight after adding someone, say whether they can be booked, then tidy the address so a
	// reload doesn't say it again.
	onMount(() => {
		if (!page.url.searchParams.has('added')) return;
		const workplaces = data.allLocations
			.filter((place) => data.hours.some((row) => row.locationId === place.id))
			.map((place) => place.name);
		showToast(
			missingLocation || missingServices
				? m.staff_added({ name: person.name })
				: m.staff_bookable_now({
						name: person.name,
						locations: new Intl.ListFormat(locale, { type: 'conjunction' }).format(workplaces)
					})
		);
		replaceState(resolve('/(app)/staff/[id]', { id: person.id }), page.state);
	});
</script>

<svelte:head>
	<title>{m.staff_edit_title({ name: person.name })} - {m.app_name()}</title>
</svelte:head>

<Toast
	message={form && 'saved' in form && form.saved ? m.common_saved() : undefined}
	source={form}
/>

<PageHeader
	title={m.staff_edit_title({ name: person.name })}
	description={person.title || undefined}
	back={{ href: resolve('/(app)/staff'), label: m.staff_title() }}
>
	{#snippet actions()}
		{#if person.isActive}
			<Badge tone="success">{m.common_active()}</Badge>
		{:else}
			<Badge>{m.common_inactive()}</Badge>
		{/if}
	{/snippet}
</PageHeader>

{#if person.isActive && (missingLocation || missingServices)}
	<div
		class="mb-6 flex items-start gap-3 rounded-xl border border-border bg-warning-soft p-4 text-sm"
	>
		<CircleAlert class="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
		<p>
			<span class="font-medium">{m.staff_not_bookable({ name: person.name })}</span>
			{missingLocation && missingServices
				? m.staff_not_bookable_both()
				: missingLocation
					? m.staff_not_bookable_location()
					: m.staff_not_bookable_services()}
		</p>
	</div>
{/if}

<div class="grid gap-6 lg:grid-cols-2">
	<section aria-labelledby="profile-heading" class="card">
		<div class="card-header">
			<h2 id="profile-heading" class="section-title">{m.staff_profile()}</h2>
		</div>
		<div class="card-body">
			<StaffProfileForm
				action="?/saveProfile"
				submitLabel={m.common_save()}
				initial={person}
				values={form?.section === 'profile' ? form.values : undefined}
				errors={form?.section === 'profile' ? form.errors : undefined}
			/>
		</div>
	</section>

	<section aria-labelledby="services-heading" class="card">
		<div class="card-header">
			<h2 id="services-heading" class="section-title">{m.staff_services_title()}</h2>
		</div>
		<div class="card-body">
			{#if data.services.length === 0}
				<p class="text-sm text-fg-muted">{m.staff_services_none()}</p>
				<a class="link mt-2 inline-block text-sm" href={resolve('/(app)/services')}>
					{m.nav_services()}
				</a>
			{:else}
				<form method="POST" action="?/saveServices" use:enhance={keepValues} class="space-y-4">
					<fieldset>
						<legend class="sr-only">{m.staff_services_legend({ name: person.name })}</legend>
						<ul class="grid gap-1 sm:grid-cols-2">
							{#each data.services as service (service.id)}
								<li>
									<label
										class="flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-muted"
									>
										<input
											type="checkbox"
											name="serviceId"
											value={service.id}
											checked={data.serviceIds.includes(service.id)}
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
		</div>
	</section>

	<section aria-labelledby="hours-heading" class="card lg:col-span-2">
		<div class="card-header">
			<h2 id="hours-heading" class="section-title">{m.staff_hours_title()}</h2>
		</div>
		<!-- The hours table needs about 30rem, so two locations sit side by side only on wide screens. -->
		<div class="card-body grid gap-4 2xl:grid-cols-2">
			{#each locationRows as { location, assignment } (location.id)}
				<div class="rounded-lg border border-border p-4" role="group" aria-label={location.name}>
					<h3 class="flex items-center gap-2 font-medium">
						<MapPin class="size-4 text-fg-subtle" aria-hidden="true" />
						{location.name}
					</h3>
					{#if !location.isActive}
						<p class="mt-1 text-sm text-fg-muted">{m.staff_hours_location_inactive()}</p>
					{/if}

					{#if assignment}
						<form
							method="POST"
							action="?/saveHours"
							use:enhance={keepValues}
							class="mt-3 space-y-3"
						>
							<input type="hidden" name="locationId" value={location.id} />
							<OpeningHoursEditor
								hours={assignment.hours}
								{locale}
								legend={m.staff_hours_legend({ location: location.name })}
								error={form?.section === 'hours' && form.locationId === location.id
									? form.hoursError
									: undefined}
							/>
							<div class="flex flex-wrap gap-2">
								<button type="submit" class="btn btn-primary">
									{m.staff_hours_save({ location: location.name })}
								</button>
							</div>
						</form>
						<form
							method="POST"
							action="?/removeLocation"
							class="mt-2"
							use:enhance={async ({ cancel }) => {
								const confirmed = await ask({
									title: m.staff_hours_remove_confirm({
										name: person.name,
										location: location.name
									}),
									message: m.staff_hours_remove_confirm_detail(),
									confirmLabel: m.staff_hours_remove({ location: location.name }),
									danger: true
								});
								if (!confirmed) cancel();
							}}
						>
							<input type="hidden" name="locationId" value={location.id} />
							<button type="submit" class="btn btn-ghost">
								{m.staff_hours_remove({ location: location.name })}
							</button>
						</form>
					{:else}
						<p class="mt-1 text-sm text-fg-muted">
							{m.staff_not_at_location({ location: location.name })}
						</p>
						<form method="POST" action="?/addLocation" use:enhance class="mt-3">
							<input type="hidden" name="locationId" value={location.id} />
							<button type="submit" class="btn btn-secondary">
								<Plus class="size-4" aria-hidden="true" />
								{m.staff_hours_add({ location: location.name })}
							</button>
						</form>
					{/if}
				</div>
			{/each}
		</div>
	</section>

	<section aria-labelledby="time-off-heading" class="card overflow-hidden lg:col-span-2">
		<div class="card-header">
			<h2 id="time-off-heading" class="section-title">{m.time_off_title()}</h2>
		</div>

		{#if data.timeOff.length === 0}
			<p class="flex items-center gap-2 px-5 pt-5 text-sm text-fg-muted">
				<CalendarOff class="size-4" aria-hidden="true" />
				{m.time_off_none()}
			</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.time_off_dates()}</th>
							<th scope="col">{m.time_off_note()}</th>
							<th scope="col"><span class="sr-only">{m.common_actions()}</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.timeOff as entry (entry.id)}
							{@const dates = formatTimeOff(entry, locale)}
							<tr>
								<td class="font-medium">{dates}</td>
								<td class="text-fg-muted">{entry.note}</td>
								<td class="text-right">
									<form method="POST" action="?/removeTimeOff" use:enhance>
										<input type="hidden" name="id" value={entry.id} />
										<button
											type="submit"
											class="btn btn-ghost btn-sm"
											aria-label={m.time_off_remove_named({ dates })}
										>
											<Trash2 class="size-3.5" aria-hidden="true" />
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

		<form
			method="POST"
			action="?/addTimeOff"
			use:enhance
			class="grid items-end gap-4 border-t border-border p-5 sm:grid-cols-4"
			class:mt-5={data.timeOff.length === 0}
		>
			<p class="text-sm text-fg-muted sm:col-span-4">{m.time_off_times_hint()}</p>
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
			<Field
				label={m.time_off_start_time()}
				name="startTime"
				type="time"
				value={form?.section === 'timeOff' ? form.values?.startTime : ''}
				error={form?.section === 'timeOff' ? form.errors?.startTime : undefined}
			/>
			<Field
				label={m.time_off_end_time()}
				name="endTime"
				type="time"
				value={form?.section === 'timeOff' ? form.values?.endTime : ''}
				error={form?.section === 'timeOff' ? form.errors?.endTime : undefined}
			/>
			<div class="sm:col-span-3">
				<Field
					label={m.time_off_note()}
					name="note"
					value={form?.section === 'timeOff' ? form.values?.note : ''}
					error={form?.section === 'timeOff' ? form.errors?.note : undefined}
				/>
			</div>
			<button type="submit" class="btn btn-primary">{m.time_off_add()}</button>
		</form>
	</section>
</div>

{#if data.canDeactivate}
	<div class="mt-6 space-y-3">
		<FormMessage kind="error" message={form?.section === 'status' ? form.statusError : undefined} />
		<form
			method="POST"
			action="?/setActive"
			use:enhance={async ({ cancel }) => {
				if (!person.isActive) return;
				const confirmed = await ask({
					title: m.staff_deactivate_confirm({ name: person.name }),
					message: m.staff_deactivate_confirm_detail(),
					confirmLabel: m.staff_deactivate()
				});
				if (!confirmed) cancel();
			}}
		>
			<input type="hidden" name="isActive" value={person.isActive ? 'false' : 'true'} />
			<button type="submit" class="btn btn-secondary">
				{#if person.isActive}
					<UserX class="size-4" aria-hidden="true" />
					{m.staff_deactivate()}
				{:else}
					<UserCheck class="size-4" aria-hidden="true" />
					{m.staff_reactivate()}
				{/if}
			</button>
		</form>
	</div>
{/if}
