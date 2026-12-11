<script lang="ts">
	import { KeyRound, Smartphone } from '@lucide/svelte';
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

	/** After the password, people with two-factor authentication on enter a code. */
	let step = $state<'password' | 'code'>('password');
	let useBackupCode = $state(false);
	let code = $state('');

	/** The code step replaces the password form, so focus moves to its field. */
	const focusInput = (node: HTMLElement) => node.querySelector('input')?.focus();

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

		const { data, error } = await authClient.signIn.email({ email, password });

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			return;
		}

		if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) {
			password = '';
			step = 'code';
			pending = false;
			return;
		}

		await enterApp();
	}

	async function verify(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		errorMessage = undefined;

		const { error } = useBackupCode
			? await authClient.twoFactor.verifyBackupCode({ code: code.trim() })
			: await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') });

		if (error) {
			errorMessage = authErrorMessage(error);
			pending = false;
			// The code step only lasts 10 minutes. After that, the password is needed again.
			if (error.code === 'INVALID_TWO_FACTOR_COOKIE') startAgain();
			return;
		}

		await enterApp();
	}

	function switchMethod() {
		useBackupCode = !useBackupCode;
		code = '';
		errorMessage = undefined;
	}

	function startAgain() {
		step = 'password';
		useBackupCode = false;
		code = '';
	}

	function signInAsSomeoneElse() {
		email = '';
		errorMessage = undefined;
		startAgain();
	}

	async function enterApp() {
		await goto(invite ? resolve('/invite/[token]', { token: invite }) : resolve('/'), {
			invalidateAll: true
		});
	}
</script>

<svelte:head>
	<title>{m.login_title()} - {m.app_name()}</title>
</svelte:head>

{#if step === 'code'}
	<span
		class="mb-4 flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-text"
	>
		{#if useBackupCode}
			<KeyRound class="size-5" aria-hidden="true" />
		{:else}
			<Smartphone class="size-5" aria-hidden="true" />
		{/if}
	</span>
	<h1 class="page-title">
		{useBackupCode ? m.two_factor_login_backup_title() : m.two_factor_login_title()}
	</h1>
	<p class="mt-1 mb-6 text-sm text-fg-muted">
		{useBackupCode ? m.two_factor_login_backup_intro() : m.two_factor_login_intro()}
	</p>

	{#key useBackupCode}
		<form method="POST" onsubmit={verify} class="space-y-4" {@attach focusInput}>
			<FormMessage kind="error" message={errorMessage} />
			{#if useBackupCode}
				<Field
					label={m.two_factor_backup_code()}
					name="code"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					required
					inputClass="h-12 font-mono text-lg tracking-wider"
					bind:value={code}
				/>
			{:else}
				<Field
					label={m.two_factor_code()}
					name="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					required
					inputClass="h-12 font-mono text-xl tracking-[0.4em]"
					bind:value={code}
				/>
			{/if}
			<AuthSubmit label={m.two_factor_continue()} {pending} />
		</form>
	{/key}

	<div class="mt-6 space-y-2 text-sm text-fg-muted">
		{#if useBackupCode}
			<p>
				<button type="button" class="link" onclick={switchMethod}>{m.two_factor_use_app()}</button>
			</p>
			<p>{m.two_factor_lost_access()}</p>
		{:else}
			<p>
				{m.two_factor_lost_phone()}
				<button type="button" class="link" onclick={switchMethod}>
					{m.two_factor_use_backup()}
				</button>
			</p>
		{/if}
		<p>
			<button type="button" class="link" onclick={signInAsSomeoneElse}>
				{m.two_factor_other_account()}
			</button>
		</p>
	</div>
{:else}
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
{/if}
