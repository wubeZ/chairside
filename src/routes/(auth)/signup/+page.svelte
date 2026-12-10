<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let name = $state('');
	let email = $state('');
	let password = $state('');
	let pending = $state(false);
	let errorMessage = $state<string>();
	/** Set when the account waits for its email address to be confirmed. */
	let checkEmail = $state<string>();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		errorMessage = undefined;

		const { data, error } = await authClient.signUp.email({
			name,
			email,
			password,
			callbackURL: resolve('/setup')
		});

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			return;
		}

		// No session means the email address needs confirming first.
		if (!data.token) {
			checkEmail = email;
			pending = false;
			return;
		}

		await goto(resolve('/'), { invalidateAll: true });
	}
</script>

<svelte:head>
	<title>{m.signup_title()} - {m.app_name()}</title>
</svelte:head>

{#if checkEmail}
	<h1 class="page-title">{m.signup_check_title()}</h1>
	<div role="status" class="mt-3 space-y-3 text-sm text-fg-muted">
		<p>{m.signup_check_body({ email: checkEmail })}</p>
		<p>{m.signup_check_spam()}</p>
	</div>
	<p class="mt-6 text-sm">
		<a class="link" href={resolve('/(auth)/login')}>{m.signup_sign_in()}</a>
	</p>
{:else}
	<h1 class="page-title">{m.signup_title()}</h1>
	<p class="mt-1 mb-6 text-sm text-fg-muted">{m.signup_intro()}</p>

	<form method="POST" onsubmit={submit} class="space-y-4">
		<FormMessage kind="error" message={errorMessage} />
		<Field label={m.field_name()} name="name" autocomplete="name" required bind:value={name} />
		<Field
			label={m.field_email()}
			name="email"
			type="email"
			autocomplete="email"
			required
			bind:value={email}
		/>
		<Field
			label={m.field_password()}
			name="password"
			type="password"
			autocomplete="new-password"
			required
			minlength={10}
			hint={m.field_password_hint()}
			bind:value={password}
		/>
		<AuthSubmit label={m.signup_submit()} {pending} />
	</form>

	<p class="mt-6 text-sm text-fg-muted">
		{m.signup_have_account()}
		<a class="link" href={resolve('/(auth)/login')}>{m.signup_sign_in()}</a>
	</p>
{/if}
