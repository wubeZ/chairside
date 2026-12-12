<script lang="ts">
	import { resolve } from '$app/paths';
	import StaffProfileForm from '#lib/components/StaffProfileForm.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// A salon with one location almost always means that one.
	const locationIds = $derived(
		form?.locationIds ?? (data.locations.length === 1 ? [data.locations[0]!.id] : [])
	);
	const serviceIds = $derived(form?.serviceIds ?? []);
</script>

<svelte:head>
	<title>{m.staff_new_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.staff_new_title()}
	back={{ href: resolve('/(app)/staff'), label: m.common_cancel() }}
/>

<div class="card card-body max-w-3xl">
	<StaffProfileForm
		submitLabel={m.staff_create()}
		initial={{ name: '', title: '', email: '', phone: '' }}
		values={form?.values}
		errors={form?.errors}
	>
		{#if data.locations.length > 0}
			<fieldset class="pt-2">
				<legend class="text-sm font-medium text-fg">{m.staff_new_locations()}</legend>
				<p class="mt-1 text-sm text-fg-muted">{m.staff_new_locations_hint()}</p>
				<ul class="mt-2 grid gap-1 sm:grid-cols-2">
					{#each data.locations as place (place.id)}
						<li>
							<label
								class="flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-muted"
							>
								<input
									type="checkbox"
									name="locationId"
									value={place.id}
									checked={locationIds.includes(place.id)}
								/>
								{place.name}
							</label>
						</li>
					{/each}
				</ul>
			</fieldset>
		{/if}

		<fieldset class="pt-2">
			<legend class="text-sm font-medium text-fg">{m.staff_new_services()}</legend>
			{#if data.services.length === 0}
				<p class="mt-1 text-sm text-fg-muted">{m.staff_new_services_none()}</p>
			{:else}
				<p class="mt-1 text-sm text-fg-muted">{m.staff_new_services_hint()}</p>
				<ul class="mt-2 grid gap-1 sm:grid-cols-2">
					{#each data.services as service (service.id)}
						<li>
							<label
								class="flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-muted"
							>
								<input
									type="checkbox"
									name="serviceId"
									value={service.id}
									checked={serviceIds.includes(service.id)}
								/>
								<span>
									{service.name}
									{#if service.category}
										<span class="text-fg-muted">{service.category}</span>
									{/if}
								</span>
							</label>
						</li>
					{/each}
				</ul>
			{/if}
		</fieldset>
	</StaffProfileForm>
</div>
