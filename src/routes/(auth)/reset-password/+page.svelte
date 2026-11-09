<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let newPassword = $state('');
	let pending = $state(false);
	let errorMessage = $state<string>();

	const token = $derived(page.url.searchParams.get('token'));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!token) return;
		pending = true;
		errorMessage = undefined;

		const { error } = await authClient.resetPassword({ newPassword, token });

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			return;
		}

		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved, plus a query
		await goto(`${resolve('/(auth)/login')}?reset=1`);
	}
</script>

<svelte:head>
	<title>{m.reset_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title mb-6">{m.reset_title()}</h1>

{#if token}
	<form method="POST" onsubmit={submit} class="space-y-4">
		<FormMessage kind="error" message={errorMessage} />
		<Field
			label={m.field_new_password()}
			name="newPassword"
			type="password"
			autocomplete="new-password"
			required
			minlength={10}
			hint={m.field_password_hint()}
			bind:value={newPassword}
		/>
		<AuthSubmit label={m.reset_submit()} {pending} />
	</form>
{:else}
	<FormMessage kind="error" message={m.reset_invalid()} />
	<p class="mt-6 text-sm text-fg-muted">
		<a class="link" href={resolve('/(auth)/forgot-password')}>{m.reset_request_new()}</a>
	</p>
{/if}
