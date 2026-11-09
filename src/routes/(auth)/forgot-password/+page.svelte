<script lang="ts">
	import { resolve } from '$app/paths';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let email = $state('');
	let pending = $state(false);
	let sent = $state(false);
	let errorMessage = $state<string>();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		errorMessage = undefined;

		const { error } = await authClient.requestPasswordReset({
			email,
			redirectTo: resolve('/(auth)/reset-password')
		});

		pending = false;
		if (error) {
			errorMessage = authErrorMessage(error);
			return;
		}
		sent = true;
	}
</script>

<svelte:head>
	<title>{m.forgot_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title mb-1">{m.forgot_title()}</h1>
<p class="mb-6 text-sm text-fg-muted">{m.forgot_intro()}</p>

<form method="POST" onsubmit={submit} class="space-y-4">
	<FormMessage kind="success" message={sent ? m.forgot_sent() : undefined} />
	<FormMessage kind="error" message={errorMessage} />
	<Field
		label={m.field_email()}
		name="email"
		type="email"
		autocomplete="email"
		required
		bind:value={email}
	/>
	<AuthSubmit label={m.forgot_submit()} {pending} />
</form>

<p class="mt-6 text-sm text-fg-muted">
	<a class="link" href={resolve('/(auth)/login')}>{m.forgot_back()}</a>
</p>
