<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { currencyOptions, localeOptions } from '#lib/settings-options.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const currencies = currencyOptions('en');
	const locales = localeOptions();
</script>

<svelte:head>
	<title>{m.company_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title mb-4">{m.company_title()}</h1>

<form method="POST" use:enhance={keepValues} class="max-w-lg space-y-4">
	<FormMessage kind="success" message={form?.saved ? m.common_saved() : undefined} />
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
	<button type="submit" class="btn btn-primary">{m.common_save()}</button>
</form>
