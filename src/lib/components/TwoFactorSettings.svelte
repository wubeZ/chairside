<script lang="ts">
	import { Copy, Download, Printer, ShieldCheck, ShieldOff } from '@lucide/svelte';
	import { invalidateAll } from '$app/navigation';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import QrCode from '#lib/components/QrCode.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import { showToast } from '#lib/toast.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		enabled: boolean;
		/** How many unused backup codes are left, when it's on. */
		codesLeft: number | null;
		email: string;
	};

	let { enabled, codesLeft, email }: Props = $props();

	/**
	 * One dialog for everything that needs the password. Setting up goes password, QR code,
	 * backup codes. New backup codes skip the QR code, and turning it off ends at the password.
	 */
	type Mode = 'setup' | 'codes' | 'off';
	type Step = 'password' | 'scan' | 'codes';

	let dialog = $state<HTMLDialogElement>();
	let mode = $state<Mode>('setup');
	let step = $state<Step>('password');
	let password = $state('');
	let code = $state('');
	let totpURI = $state('');
	let backupCodes = $state<string[]>([]);
	let saved = $state(false);
	let pending = $state(false);
	let errorMessage = $state<string>();

	const STEPS: { id: Step; label: () => string }[] = [
		{ id: 'password', label: m.two_factor_step_password },
		{ id: 'scan', label: m.two_factor_step_scan },
		{ id: 'codes', label: m.two_factor_step_codes }
	];
	const stepIndex = $derived(STEPS.findIndex((item) => item.id === step));

	const title = $derived(
		mode === 'setup'
			? m.two_factor_setup_title()
			: mode === 'codes'
				? m.two_factor_new_codes()
				: m.two_factor_turn_off_title()
	);

	/** The key inside the QR code, in groups of four, for typing into the app by hand. */
	const manualKey = $derived(
		totpURI
			? (new URL(totpURI).searchParams.get('secret') ?? '').replace(/(.{4})(?=.)/g, '$1 ')
			: ''
	);

	/** Each step replaces what had focus, so focus moves to the step's heading. */
	const focusOnMount = (node: HTMLElement) => node.focus();

	function open(next: Mode) {
		mode = next;
		step = 'password';
		password = '';
		code = '';
		totpURI = '';
		backupCodes = [];
		saved = false;
		errorMessage = undefined;
		dialog?.showModal();
	}

	function close() {
		dialog?.close();
	}

	/** Backup codes are shown once, so Escape can't close the dialog before they're saved. */
	function oncancel(event: Event) {
		if (step === 'codes' && !saved) event.preventDefault();
	}

	function onclose() {
		password = '';
		code = '';
		totpURI = '';
		backupCodes = [];
	}

	async function run(action: () => Promise<{ error: { status: number; code?: string } | null }>) {
		pending = true;
		errorMessage = undefined;
		const { error } = await action();
		pending = false;
		if (error) errorMessage = authErrorMessage(error);
		return !error;
	}

	async function submitPassword(event: SubmitEvent) {
		event.preventDefault();

		if (mode === 'setup') {
			const ok = await run(async () => {
				const { data, error } = await authClient.twoFactor.enable({ password });
				if (data && 'totpURI' in data && data.totpURI) {
					totpURI = data.totpURI;
					backupCodes = data.backupCodes ?? [];
				}
				return { error };
			});
			if (ok && totpURI) step = 'scan';
		} else if (mode === 'codes') {
			const ok = await run(async () => {
				const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
				backupCodes = data?.backupCodes ?? [];
				return { error };
			});
			if (ok) {
				step = 'codes';
				await invalidateAll();
			}
		} else {
			const ok = await run(() => authClient.twoFactor.disable({ password }));
			if (ok) {
				close();
				showToast(m.two_factor_turned_off());
				await invalidateAll();
			}
		}
		password = '';
	}

	async function submitCode(event: SubmitEvent) {
		event.preventDefault();
		const ok = await run(() => authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') }));
		if (!ok) return;
		code = '';
		step = 'codes';
		showToast(m.two_factor_turned_on());
		await invalidateAll();
	}

	async function copy(text: string, done: string) {
		await navigator.clipboard.writeText(text);
		showToast(done);
	}

	const codesText = $derived(
		[m.two_factor_file_heading({ email }), '', ...backupCodes].join('\n') + '\n'
	);

	function download() {
		const url = URL.createObjectURL(new Blob([codesText], { type: 'text/plain' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = 'chairside-backup-codes.txt';
		link.click();
		URL.revokeObjectURL(url);
	}

	function print() {
		const root = document.documentElement;
		root.classList.add('printing-codes');
		addEventListener('afterprint', () => root.classList.remove('printing-codes'), { once: true });
		window.print();
	}
</script>

<section aria-labelledby="two-factor-heading" class="card">
	<div class="flex flex-wrap items-center gap-4 px-5 py-4">
		<span
			class={[
				'flex size-10 shrink-0 items-center justify-center rounded-lg',
				enabled ? 'bg-success-soft text-success' : 'bg-muted text-fg-subtle'
			]}
		>
			{#if enabled}
				<ShieldCheck class="size-5" aria-hidden="true" />
			{:else}
				<ShieldOff class="size-5" aria-hidden="true" />
			{/if}
		</span>
		<div class="min-w-0 flex-1">
			<h2 id="two-factor-heading" class="section-title flex flex-wrap items-center gap-2">
				{m.two_factor_title()}
				<Badge tone={enabled ? 'success' : 'neutral'}>
					{enabled ? m.two_factor_on() : m.two_factor_off()}
				</Badge>
			</h2>
			<p class="mt-0.5 text-sm text-fg-muted">
				{#if enabled}
					{m.two_factor_on_intro()}
					{#if codesLeft === 0}
						<span class="text-warning">{m.two_factor_codes_none()}</span>
					{:else if codesLeft !== null}
						{m.two_factor_codes_left({ count: codesLeft })}
					{/if}
				{:else}
					{m.two_factor_off_intro()}
				{/if}
			</p>
		</div>
		{#if !enabled}
			<button type="button" class="btn btn-primary" onclick={() => open('setup')}>
				{m.two_factor_set_up()}
			</button>
		{/if}
	</div>
	{#if enabled}
		<div
			class="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3 text-sm text-fg-muted"
		>
			<button type="button" class="btn btn-secondary btn-sm" onclick={() => open('codes')}>
				{m.two_factor_new_codes()}
			</button>
			<button
				type="button"
				class="btn btn-ghost btn-sm text-danger hover:text-danger"
				onclick={() => open('off')}
			>
				{m.two_factor_turn_off()}
			</button>
			<span class="ml-auto">{m.two_factor_password_note()}</span>
		</div>
	{/if}
</section>

<dialog
	bind:this={dialog}
	aria-labelledby="two-factor-dialog-title"
	class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-border bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
	{oncancel}
	{onclose}
>
	<div class="px-6 pt-5">
		<h2 id="two-factor-dialog-title" class="text-base font-semibold">{title}</h2>
		{#if mode === 'setup'}
			<ol aria-label={m.two_factor_steps()} class="mt-3 flex gap-2 text-xs text-fg-subtle">
				{#each STEPS as item, index (item.id)}
					<li
						class={['flex-1', index === stepIndex && 'font-semibold text-fg']}
						aria-current={index === stepIndex ? 'step' : undefined}
					>
						<span
							class={[
								'mb-1.5 block h-1 rounded-full',
								index <= stepIndex ? 'bg-accent' : 'bg-muted'
							]}
						></span>
						{item.label()}
					</li>
				{/each}
			</ol>
		{/if}
	</div>

	{#if step === 'password'}
		<form method="POST" onsubmit={submitPassword}>
			<div class="space-y-4 px-6 py-5">
				<p class="text-sm text-fg-muted">
					{mode === 'setup'
						? m.two_factor_password_intro()
						: mode === 'codes'
							? m.two_factor_new_codes_intro()
							: m.two_factor_turn_off_intro()}
				</p>
				<FormMessage kind="error" message={errorMessage} />
				<Field
					label={m.account_current_password()}
					name="password"
					type="password"
					autocomplete="current-password"
					required
					bind:value={password}
				/>
			</div>
			<div class="flex justify-end gap-2 border-t border-border px-6 py-4">
				<button type="button" class="btn btn-ghost" onclick={close}>{m.common_cancel()}</button>
				<button
					type="submit"
					class={['btn', mode === 'off' ? 'btn-danger' : 'btn-primary']}
					disabled={pending}
				>
					{mode === 'off' ? m.two_factor_turn_off() : m.two_factor_continue()}
				</button>
			</div>
		</form>
	{:else if step === 'scan'}
		<form method="POST" onsubmit={submitCode}>
			<div class="space-y-5 px-6 py-5">
				<h3 class="sr-only" tabindex="-1" {@attach focusOnMount}>{m.two_factor_step_scan()}</h3>
				<div class="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
					<div class="w-fit rounded-lg border border-border p-2">
						<QrCode value={totpURI} label={m.two_factor_qr_label()} />
					</div>
					<div class="min-w-0 text-sm">
						<p class="text-fg-muted">{m.two_factor_scan_intro()}</p>
						<p class="mt-3 font-medium">{m.two_factor_manual_key()}</p>
						<div class="mt-1.5 flex items-center gap-2">
							<p
								class="min-w-0 flex-1 rounded-lg border border-border bg-canvas px-2.5 py-1.5 font-mono text-xs leading-relaxed select-all"
							>
								{manualKey}
							</p>
							<button
								type="button"
								class="btn btn-secondary btn-sm"
								aria-label={m.two_factor_copy_key()}
								onclick={() => copy(manualKey.replace(/\s/g, ''), m.two_factor_key_copied())}
							>
								<Copy class="size-4" aria-hidden="true" />
								{m.two_factor_copy()}
							</button>
						</div>
					</div>
				</div>
				<FormMessage kind="error" message={errorMessage} />
				<Field
					label={m.two_factor_code()}
					name="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					required
					hint={m.two_factor_code_hint()}
					inputClass="h-12 font-mono text-xl tracking-[0.4em]"
					bind:value={code}
				/>
			</div>
			<div class="flex justify-end gap-2 border-t border-border px-6 py-4">
				<button type="button" class="btn btn-ghost" onclick={close}>{m.common_cancel()}</button>
				<button type="submit" class="btn btn-primary" disabled={pending}>
					{m.two_factor_continue()}
				</button>
			</div>
		</form>
	{:else}
		<div class="space-y-4 px-6 py-5">
			<div>
				<h3 class="text-sm font-semibold" tabindex="-1" {@attach focusOnMount}>
					{m.two_factor_backup_title()}
				</h3>
				<p class="mt-1 text-sm text-fg-muted">{m.two_factor_backup_intro()}</p>
			</div>
			<div class="print-codes">
				<p class="mb-3 hidden font-semibold print:block">
					{m.two_factor_file_heading({ email })}
				</p>
				<ol
					aria-label={m.two_factor_backup_list()}
					class="grid grid-flow-col grid-cols-2 grid-rows-5 gap-x-6 gap-y-1.5 rounded-lg border border-border bg-canvas px-4 py-3 font-mono text-sm"
				>
					{#each backupCodes as backupCode, index (backupCode)}
						<li>
							<span class="mr-2 inline-block w-5 text-fg-subtle">{index + 1}</span>{backupCode}
						</li>
					{/each}
				</ol>
			</div>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn btn-secondary btn-sm"
					aria-label={m.two_factor_copy_codes()}
					onclick={() => copy(backupCodes.join('\n'), m.two_factor_backup_copied())}
				>
					<Copy class="size-4" aria-hidden="true" />
					{m.two_factor_copy()}
				</button>
				<button type="button" class="btn btn-secondary btn-sm" onclick={download}>
					<Download class="size-4" aria-hidden="true" />
					{m.two_factor_download()}
				</button>
				<button type="button" class="btn btn-secondary btn-sm" onclick={print}>
					<Printer class="size-4" aria-hidden="true" />
					{m.two_factor_print()}
				</button>
			</div>
			<label class="flex min-h-9 items-center gap-2 text-sm">
				<input type="checkbox" bind:checked={saved} />
				{m.two_factor_backup_saved()}
			</label>
		</div>
		<div class="flex justify-end border-t border-border px-6 py-4">
			<button type="button" class="btn btn-primary" disabled={!saved} onclick={close}>
				{m.two_factor_done()}
			</button>
		</div>
	{/if}
</dialog>
