<script lang="ts">
	import { KeyRound, LogOut, Monitor, UserRound } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import AuthSubmit from '#lib/components/AuthSubmit.svelte';
	import TwoFactorSettings from '#lib/components/TwoFactorSettings.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { keepValues } from '#lib/forms.ts';
	import { showToast } from '#lib/toast.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let currentPassword = $state('');
	let newPassword = $state('');
	let pending = $state(false);
	let passwordError = $state<string>();

	/** Through Better Auth's handler, so its rate limit applies to guesses at the current password. */
	async function changePassword(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		passwordError = undefined;

		const { error } = await authClient.changePassword({
			currentPassword,
			newPassword,
			revokeOtherSessions: true
		});

		pending = false;
		if (error) {
			passwordError = authErrorMessage(error);
			return;
		}
		currentPassword = '';
		newPassword = '';
		showToast(m.account_password_changed());
		await invalidateAll();
	}

	const deviceLabel = (device: (typeof data.sessions)[number]['device']) =>
		device
			? [device.browser, device.system].filter(Boolean).join(` ${m.account_device_on()} `)
			: m.account_device_unknown();
</script>

<svelte:head>
	<title>{m.account_title()} - {m.app_name()}</title>
</svelte:head>

<Toast message={form?.saved ? m.common_saved() : undefined} source={form} />
<Toast message={form?.signedOutOthers ? m.account_signed_out_others() : undefined} source={form} />

<PageHeader title={m.account_title()} description={data.user.email} />

{#if data.demo}
	<DemoNotice>{m.demo_account_locked()}</DemoNotice>
{:else}
	<div class="grid gap-6 lg:grid-cols-2">
		<section aria-labelledby="profile-heading" class="card">
			<div class="card-header">
				<h2 id="profile-heading" class="section-title flex items-center gap-2">
					<UserRound class="size-4 text-fg-subtle" aria-hidden="true" />
					{m.account_profile()}
				</h2>
			</div>
			<form
				method="POST"
				action="?/saveProfile"
				use:enhance={keepValues}
				class="card-body space-y-4"
			>
				<Field
					label={m.field_name()}
					name="name"
					autocomplete="name"
					required
					value={form?.values?.name ?? data.user.name}
					error={form?.errors?.name}
				/>
				<p class="text-xs text-fg-muted">{m.account_email_note({ email: data.user.email })}</p>
				<button type="submit" class="btn btn-primary">{m.common_save()}</button>
			</form>
		</section>

		<section aria-labelledby="password-heading" class="card">
			<div class="card-header">
				<h2 id="password-heading" class="section-title flex items-center gap-2">
					<KeyRound class="size-4 text-fg-subtle" aria-hidden="true" />
					{m.account_password()}
				</h2>
			</div>
			<form method="POST" onsubmit={changePassword} class="card-body space-y-4">
				<FormMessage kind="error" message={passwordError} />
				<Field
					label={m.account_current_password()}
					name="currentPassword"
					type="password"
					autocomplete="current-password"
					required
					bind:value={currentPassword}
				/>
				<Field
					label={m.field_new_password()}
					name="newPassword"
					type="password"
					autocomplete="new-password"
					required
					minlength={10}
					hint={m.account_password_hint()}
					bind:value={newPassword}
				/>
				<div class="max-w-xs">
					<AuthSubmit label={m.account_change_password()} {pending} />
				</div>
			</form>
		</section>

		<div class="lg:col-span-2">
			<TwoFactorSettings
				enabled={data.twoFactorEnabled}
				codesLeft={data.codesLeft}
				email={data.user.email}
			/>
		</div>

		<section aria-labelledby="sessions-heading" class="card overflow-hidden lg:col-span-2">
			<div class="card-header">
				<h2 id="sessions-heading" class="section-title flex items-center gap-2">
					<Monitor class="size-4 text-fg-subtle" aria-hidden="true" />
					{m.account_sessions()}
				</h2>
				{#if data.sessions.length > 1}
					<form method="POST" action="?/signOutOthers" use:enhance>
						<button type="submit" class="btn btn-secondary btn-sm">
							<LogOut class="size-4" aria-hidden="true" />
							{m.account_sign_out_others()}
						</button>
					</form>
				{/if}
			</div>
			<ul class="divide-y divide-border">
				{#each data.sessions as session (session.id)}
					<li class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
						<span class="font-medium">{deviceLabel(session.device)}</span>
						<span class="flex items-center gap-3 text-fg-muted">
							{m.account_last_active({ when: session.lastActive })}
							{#if session.current}<Badge tone="success">{m.account_this_device()}</Badge>{/if}
						</span>
					</li>
				{/each}
			</ul>
		</section>
	</div>
{/if}
