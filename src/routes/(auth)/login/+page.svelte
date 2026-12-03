<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
	import { m } from '#lib/paraglide/messages.js';

	let email = $state('');
	let password = $state('');
	let pending = $state(false);
	let errorMessage = $state<string>();

	const passwordWasReset = $derived(page.url.searchParams.has('reset'));
	const invite = $derived(page.url.searchParams.get('invite'));
	const demo = $derived(page.data.demo);

	function fillDemoLogin() {
		if (!demo) return;
		email = demo.email;
		password = demo.password;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		errorMessage = undefined;

		const { error } = await authClient.signIn.email({ email, password });

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			return;
		}

		await goto(invite ? resolve('/invite/[token]', { token: invite }) : resolve('/'), {
			invalidateAll: true
		});
	}
</script>

<svelte:head>
	<title>{m.login_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title">{m.login_title()}</h1>
<p class="mt-1 mb-6 text-sm text-fg-muted">{m.login_intro()}</p>

{#if demo}
	<DemoNotice class="mb-6">
		<p class="font-semibold">{m.demo_login_title()}</p>
		<p class="mt-1">{m.demo_login_intro()}</p>
		<dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
			<dt>{m.field_email()}</dt>
			<dd class="font-mono break-all">{demo.email}</dd>
			<dt>{m.field_password()}</dt>
			<dd class="font-mono break-all">{demo.password}</dd>
		</dl>
		<button type="button" class="btn btn-secondary btn-sm mt-3" onclick={fillDemoLogin}>
			{m.demo_login_fill()}
		</button>
	</DemoNotice>
{/if}

<form method="POST" onsubmit={submit} class="space-y-4">
	<FormMessage kind="success" message={passwordWasReset ? m.reset_done() : undefined} />
	<FormMessage kind="error" message={errorMessage} />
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
		autocomplete="current-password"
		required
		bind:value={password}
	/>
	<AuthSubmit label={m.login_submit()} {pending} />
</form>

{#if !demo}
	<div class="mt-6 space-y-2 text-sm text-fg-muted">
		<p><a class="link" href={resolve('/(auth)/forgot-password')}>{m.login_forgot()}</a></p>
		<p>
			{m.login_no_account()}
			<a class="link" href={resolve('/(auth)/signup')}>{m.login_create_account()}</a>
		</p>
	</div>
{/if}
