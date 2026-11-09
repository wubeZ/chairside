<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	const preview = $derived(form?.stage === 'preview' ? form : undefined);
	const done = $derived(form?.stage === 'done' ? form : undefined);
	const report = $derived(preview ?? done);

	const fields = [
		{ key: 'fullName', label: () => m.import_field_full_name() },
		{ key: 'firstName', label: () => m.import_field_first_name() },
		{ key: 'lastName', label: () => m.import_field_last_name() },
		{ key: 'email', label: () => m.import_field_email() },
		{ key: 'phone', label: () => m.import_field_phone() },
		{ key: 'allergies', label: () => m.import_field_allergies() },
		{ key: 'preferences', label: () => m.import_field_preferences() }
	] as const;

	const columnOptions = $derived([
		{ value: '', label: m.import_not_used() },
		...(preview?.headers ?? []).map((header, index) => ({
			value: String(index),
			label: header || `#${index + 1}`
		}))
	]);

	let pending = $state(false);
</script>

<svelte:head>
	<title>{m.import_title()} - {m.app_name()}</title>
</svelte:head>

<PageHeader
	title={m.import_title()}
	description={m.import_intro()}
	back={{ href: resolve('/(app)/clients'), label: m.client_back() }}
/>

<div class="max-w-3xl space-y-6">
	<FormMessage kind="error" message={form?.error ?? preview?.columnError} />

	{#if done}
		<div
			role="status"
			class="rounded-xl border border-success/30 bg-success-soft p-4 text-sm text-fg"
		>
			<p class="font-semibold text-success">{m.import_done({ count: done.imported })}</p>
			{#if done.duplicates > 0}
				<p class="mt-1">{m.import_done_duplicates({ count: done.duplicates })}</p>
			{/if}
			{#if done.failureCount > 0}
				<p class="mt-1">{m.import_done_failed({ count: done.failureCount })}</p>
			{/if}
			<a class="link mt-2 inline-block" href={resolve('/(app)/clients')}>
				{m.import_view_clients()}
			</a>
		</div>
	{/if}

	<form
		method="POST"
		action="?/preview"
		enctype="multipart/form-data"
		class="card card-body space-y-5"
		use:enhance={() => {
			pending = true;
			return async ({ result, update }) => {
				const finished = result.type === 'success' && result.data?.stage === 'done';
				// The file stays selected between steps, until the import has finished.
				await update({ reset: finished });
				pending = false;
			};
		}}
	>
		<div>
			<label for="csv-file" class="label">
				{m.import_file()}
			</label>
			<input
				id="csv-file"
				type="file"
				name="file"
				accept=".csv,.txt,text/csv"
				required
				class="mt-1.5 block w-full rounded-lg border border-dashed border-border-input bg-canvas p-3 text-sm text-fg-muted file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-4 file:py-1.5 file:text-sm file:font-medium file:text-fg"
			/>
		</div>

		{#if preview}
			<input type="hidden" name="map_submitted" value="1" />
			<fieldset>
				<legend class="section-title">{m.import_columns()}</legend>
				<p class="mb-3 text-sm text-fg-muted">{m.import_columns_hint()}</p>
				<div class="grid gap-3 sm:grid-cols-2">
					{#each fields as field (field.key)}
						<SelectField
							label={field.label()}
							name="map_{field.key}"
							options={columnOptions}
							value={preview.mapping[field.key]?.toString() ?? ''}
						/>
					{/each}
				</div>
			</fieldset>
		{/if}

		<div class="flex flex-wrap gap-2">
			<button type="submit" class="btn btn-secondary" disabled={pending}>
				{preview ? m.import_update_preview() : m.import_preview()}
			</button>
			{#if preview && !preview.columnError && preview.ready > 0}
				<button type="submit" formaction="?/import" class="btn btn-primary" disabled={pending}>
					{m.import_confirm({ count: preview.ready })}
				</button>
			{/if}
		</div>
	</form>

	{#if preview && !preview.columnError}
		<section aria-labelledby="summary-heading" role="status" class="card card-body">
			<h2 id="summary-heading" class="section-title mb-2">{m.import_summary()}</h2>
			<ul class="space-y-1 text-sm">
				<li>{m.import_ready({ count: preview.ready })}</li>
				<li>{m.import_duplicates({ count: preview.duplicates })}</li>
				<li>{m.import_failed({ count: preview.failureCount })}</li>
			</ul>
			{#if preview.ready === 0}
				<p class="mt-2 text-sm">{m.import_nothing()}</p>
			{/if}
		</section>

		{#if preview.sample.length > 0}
			<section aria-labelledby="sample-heading" class="card overflow-hidden">
				<h2 id="sample-heading" class="section-title px-5 pt-4 pb-3">{m.import_sample()}</h2>
				<div class="overflow-x-auto">
					<table class="data-table">
						<thead>
							<tr>
								<th scope="col">{m.import_field_first_name()}</th>
								<th scope="col">{m.import_field_last_name()}</th>
								<th scope="col">{m.import_field_email()}</th>
								<th scope="col">{m.import_field_phone()}</th>
							</tr>
						</thead>
						<tbody>
							{#each preview.sample as row, index (index)}
								<tr>
									<td>{row.firstName}</td>
									<td>{row.lastName}</td>
									<td>{row.email}</td>
									<td>{row.phone}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		{/if}
	{/if}

	{#if report && report.failureCount > 0}
		<section aria-labelledby="failures-heading" class="card overflow-hidden">
			<h2 id="failures-heading" class="section-title px-5 pt-4 pb-3">{m.import_failures()}</h2>
			{#if report.failureCount > report.failures.length}
				<p class="mb-2 text-sm">
					{m.import_failures_more({ shown: report.failures.length, total: report.failureCount })}
				</p>
			{/if}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.import_row()}</th>
							<th scope="col">{m.import_problem()}</th>
						</tr>
					</thead>
					<tbody>
						{#each report.failures as failure (failure.row)}
							<tr>
								<td>{failure.row}</td>
								<td>{failure.problem}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</div>
