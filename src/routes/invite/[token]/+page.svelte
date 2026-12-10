<script lang="ts">
	import { tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import AuthShell from '#lib/components/ui/AuthShell.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form, params }: PageProps = $props();

	let name = $state('');
	let password = $state('');
	let pending = $state(false);
	let errorMessage = $state<string>();
	/** Set when the new account waits for its email address to be confirmed. */
	let checkEmail = $state(false);
	let acceptForm = $state<HTMLFormElement>();

	const signInHref = $derived(
		`${resolve('/(auth)/login')}?invite=${encodeURIComponent(params.token)}`
	);

	async function signUp(event: SubmitEvent) {
		event.preventDefault();
		if (data.state !== 'sign_up') return;
		pending = true;
		errorMessage = undefined;

		const { data: created, error } = await authClient.signUp.email({
			name,
			email: data.email,
			password,
			// The emailed link signs them in and brings them back here, which then accepts.
			callbackURL: `${page.url.pathname}?joined`
		});

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			return;
		}

		if (!created.token) {
			checkEmail = true;
			pending = false;
			return;
		}

		// Refresh to pick up the new session; the page then shows the accept form.
		await invalidateAll();
		await tick();
		acceptForm?.requestSubmit();
	}

	// Back from confirming their email: they already chose to join when they signed up.
	let autoAccepted = false;
	$effect(() => {
		if (data.state === 'accept' && page.url.searchParams.has('joined') && !autoAccepted) {
			autoAccepted = true;
			acceptForm?.requestSubmit();
		}
	});

	async function signOut() {
		await authClient.signOut();
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>{m.app_name()}</title>
</svelte:head>

<AuthShell>
	<div class="space-y-4">
		{#if data.state === 'invalid'}
			<h1 class="page-title">{m.invite_invalid_title()}</h1>
			<p class="text-sm text-fg-muted">{m.invite_invalid()}</p>
		{:else}
			<h1 class="page-title">{m.invite_title({ company: data.companyName })}</h1>
			<p class="text-sm text-fg-muted">
				{data.role === 'stylist'
					? m.invite_intro_stylist({ email: data.email })
					: data.role === 'manager'
						? m.invite_intro_manager({
								email: data.email,
								locations: new Intl.ListFormat('en', { type: 'conjunction' }).format(
									data.locationNames
								)
							})
						: m.invite_intro({ email: data.email })}
			</p>
			<FormMessage kind="error" message={form?.message} />

			{#if data.state === 'accept'}
				<form method="POST" action="?/accept" bind:this={acceptForm}>
					<button type="submit" class="btn btn-primary w-full">{m.invite_accept()}</button>
				</form>
			{:else if data.state === 'sign_up' && checkEmail}
				<div role="status" class="space-y-3 text-sm text-fg-muted">
					<h2 class="text-base font-semibold text-fg">{m.signup_check_title()}</h2>
					<p>{m.signup_check_body({ email: data.email })}</p>
					<p>{m.signup_check_spam()}</p>
				</div>
			{:else if data.state === 'sign_up'}
				<p class="text-sm text-fg-muted">{m.invite_create_account()}</p>
				<form method="POST" onsubmit={signUp} class="space-y-4">
					<FormMessage kind="error" message={errorMessage} />
					<Field
						label={m.field_name()}
						name="name"
						autocomplete="name"
						required
						bind:value={name}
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
					<AuthSubmit label={m.invite_submit_signup()} {pending} />
				</form>
			{:else if data.state === 'sign_in'}
				<p class="text-sm text-fg-muted">{m.invite_sign_in()}</p>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve above -->
				<a class="btn btn-primary w-full" href={signInHref}>{m.invite_sign_in_link()}</a>
			{:else if data.state === 'wrong_account'}
				<FormMessage
					kind="error"
					message={m.invite_wrong_account({ current: data.current, email: data.email })}
				/>
				<button type="button" class="btn btn-secondary w-full" onclick={signOut}>
					{m.nav_sign_out()}
				</button>
			{:else if data.state === 'already_member'}
				<FormMessage kind="error" message={m.invite_already_member()} />
				<button
					type="button"
					class="btn btn-secondary w-full"
					onclick={() => goto(resolve('/(app)/dashboard'))}
				>
					{m.invite_go_home()}
				</button>
			{/if}
		{/if}
	</div>
</AuthShell>
