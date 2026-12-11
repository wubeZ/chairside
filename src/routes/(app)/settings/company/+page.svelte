<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { currencyOptions, localeOptions } from '#lib/settings-options.ts';
	import { weekStartOptions } from '#lib/week-start.ts';
	import { REMINDER_HOURS, type ReminderHours } from '#lib/reminder-hours.ts';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const currencies = currencyOptions('en');
	const locales = localeOptions();
	const weekStarts = $derived(weekStartOptions(data.company.locale));

	const reminderLabels: Record<ReminderHours, () => string> = {
		2: () => m.company_reminders_hours({ hours: 2 }),
		24: m.company_reminders_day,
		48: m.company_reminders_two_days
	};
	const reminderOptions = [
		{ value: '', label: m.company_reminders_off() },
		...REMINDER_HOURS.map((hours) => ({ value: String(hours), label: reminderLabels[hours]() }))
	];
</script>

<svelte:head>
	<title>{m.company_title()} - {m.app_name()}</title>
</svelte:head>

<Toast message={form?.saved ? m.common_saved() : undefined} source={form} />

<PageHeader title={m.company_title()} />

<form method="POST" use:enhance={keepValues} class="card card-body max-w-2xl space-y-5">
	<Field
		label={m.company_name()}
		name="name"
		autocomplete="organization"
		required
		value={form?.values?.name ?? data.company.name}
		error={form?.errors?.name}
	/>
	<SelectField
		label={m.company_currency()}
		name="currency"
		required
		options={currencies}
		value={form?.values?.currency ?? data.company.currency}
		error={form?.errors?.currency}
		disabled={data.currencyLocked}
		hint={data.currencyLocked ? m.company_currency_locked() : undefined}
	/>
	{#if data.currencyLocked}
		<input type="hidden" name="currency" value={data.company.currency} />
	{/if}
	<SelectField
		label={m.company_locale()}
		name="locale"
		required
		options={locales}
		value={form?.values?.locale ?? data.company.locale}
		error={form?.errors?.locale}
	/>
	<SelectField
		label={m.company_week_start()}
		name="weekStart"
		required
		options={weekStarts}
		value={form?.values?.weekStart ?? String(data.company.weekStart)}
		error={form?.errors?.weekStart}
		hint={m.company_week_start_hint()}
	/>
	<SelectField
		label={m.company_reminders()}
		name="reminderEmailHours"
		options={reminderOptions}
		value={form?.values?.reminderEmailHours ?? String(data.reminderEmailHours ?? '')}
		error={form?.errors?.reminderEmailHours}
		hint={data.canSendEmail ? m.company_reminders_hint() : m.company_reminders_no_provider()}
	/>
	<button type="submit" class="btn btn-primary">{m.common_save()}</button>
</form>
