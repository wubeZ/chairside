<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import {
		BOOKING_CUTOFF_HOURS,
		BOOKING_NOTICE_MINUTES,
		BOOKING_WINDOW_DAYS
	} from '#lib/booking-options.ts';
	import Field from '#lib/components/Field.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const settings = $derived(data.settings);
	const errors = $derived(form && 'errors' in form ? form.errors : undefined);

	const hours = (count: number) =>
		new Intl.NumberFormat(data.company.locale, {
			style: 'unit',
			unit: 'hour',
			unitDisplay: 'long'
		}).format(count);
	const days = (count: number) =>
		new Intl.NumberFormat(data.company.locale, {
			style: 'unit',
			unit: 'day',
			unitDisplay: 'long'
		}).format(count);

	const noticeOptions = BOOKING_NOTICE_MINUTES.map((minutes) => ({
		value: String(minutes),
		label: minutes === 0 ? m.booking_settings_no_notice() : hours(minutes / 60)
	}));
	const windowOptions = BOOKING_WINDOW_DAYS.map((count) => ({
		value: String(count),
		label: days(count)
	}));
	const cutoffOptions = BOOKING_CUTOFF_HOURS.map((count) => ({
		value: String(count),
		label:
			count === 0
				? m.booking_settings_cancel_any_time()
				: m.booking_settings_cancel_before({ time: hours(count) })
	}));

	// The saved address, or a suggestion from the company name; editable, and reset after saving.
	let slug = $derived(
		form && 'values' in form && form.values ? (form.values.slug ?? '') : data.suggestedSlug
	);
</script>

<svelte:head>
	<title>{m.booking_settings_title()} - {m.app_name()}</title>
</svelte:head>

<Toast message={form && 'saved' in form ? m.common_saved() : undefined} source={form} />

<PageHeader title={m.booking_settings_title()} description={m.booking_settings_intro()} />

<form method="POST" use:enhance={keepValues} class="max-w-2xl space-y-8">
	<section aria-labelledby="booking-on-heading" class="space-y-4">
		<h2 id="booking-on-heading" class="section-title">{m.booking_settings_page()}</h2>
		<label class="flex items-start gap-3">
			<input
				type="checkbox"
				name="enabled"
				class="mt-0.5"
				checked={form && 'values' in form && form.values
					? form.values.enabled === 'on'
					: settings.enabled}
			/>
			<span>
				<span class="block font-medium text-fg">{m.booking_settings_enabled()}</span>
				<span class="block text-sm text-fg-muted">{m.booking_settings_enabled_hint()}</span>
			</span>
		</label>
		<Field
			label={m.booking_settings_slug()}
			name="slug"
			autocomplete="off"
			spellcheck="false"
			hint={m.booking_settings_slug_hint({ address: `${data.bookingBase}${slug || '…'}` })}
			bind:value={slug}
			error={errors?.slug}
		/>
		{#if settings.enabled && settings.slug}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- the public page, by its full address -->
			<a
				class="link inline-flex items-center gap-1.5 text-sm"
				href="/book/{settings.slug}"
				target="_blank"
			>
				{m.booking_settings_open()}
				<ExternalLink class="size-3.5" aria-hidden="true" />
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
	</section>

	<section aria-labelledby="booking-rules-heading" class="space-y-4 border-t border-border pt-6">
		<h2 id="booking-rules-heading" class="section-title">{m.booking_settings_rules()}</h2>
		<div class="grid gap-4 sm:grid-cols-3">
			<SelectField
				label={m.booking_settings_notice()}
				name="minNoticeMinutes"
				options={noticeOptions}
				value={form && 'values' in form && form.values
					? form.values.minNoticeMinutes
					: String(settings.minNoticeMinutes)}
				error={errors?.minNoticeMinutes}
			/>
			<SelectField
				label={m.booking_settings_window()}
				name="maxDaysAhead"
				options={windowOptions}
				value={form && 'values' in form && form.values
					? form.values.maxDaysAhead
					: String(settings.maxDaysAhead)}
				error={errors?.maxDaysAhead}
			/>
			<SelectField
				label={m.booking_settings_cutoff()}
				name="cancelCutoffHours"
				options={cutoffOptions}
				value={form && 'values' in form && form.values
					? form.values.cancelCutoffHours
					: String(settings.cancelCutoffHours)}
				error={errors?.cancelCutoffHours}
			/>
		</div>
	</section>

	<fieldset class="space-y-3 border-t border-border pt-6">
		<legend class="section-title">{m.booking_settings_services()}</legend>
		<p class="text-sm text-fg-muted">{m.booking_settings_services_hint()}</p>
		{#if settings.services.length === 0}
			<p class="text-sm text-fg-muted">{m.booking_settings_no_services()}</p>
		{/if}
		<ul class="grid gap-2 sm:grid-cols-2">
			{#each settings.services as item (item.id)}
				<li>
					<label class="flex items-center gap-3 text-sm">
						<input
							type="checkbox"
							name="serviceIds"
							value={item.id}
							checked={item.bookableOnline}
						/>
						<span>{item.name} <span class="text-fg-muted">{item.category}</span></span>
					</label>
				</li>
			{/each}
		</ul>
	</fieldset>

	<fieldset class="space-y-3 border-t border-border pt-6">
		<legend class="section-title">{m.booking_settings_stylists()}</legend>
		<p class="text-sm text-fg-muted">{m.booking_settings_stylists_hint()}</p>
		{#if settings.stylists.length === 0}
			<p class="text-sm text-fg-muted">{m.booking_settings_no_stylists()}</p>
		{/if}
		<ul class="grid gap-2 sm:grid-cols-2">
			{#each settings.stylists as person (person.id)}
				<li>
					<label class="flex items-center gap-3 text-sm">
						<input
							type="checkbox"
							name="staffIds"
							value={person.id}
							checked={person.bookableOnline}
						/>
						{person.name}
					</label>
				</li>
			{/each}
		</ul>
	</fieldset>

	<div class="border-t border-border pt-6">
		<button type="submit" class="btn btn-primary">{m.common_save()}</button>
	</div>
</form>
