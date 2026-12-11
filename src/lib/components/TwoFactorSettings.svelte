<script lang="ts">
	import { Copy, ShieldCheck } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { authClient, authErrorMessage } from '#lib/auth-client.ts';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import QrCode from '#lib/components/QrCode.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import { showToast } from '#lib/toast.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	type Props = { enabled: boolean };

	let { enabled }: Props = $props();

	/** Setting up shows the QR code, then the backup codes. They're only ever held in the page. */
	let stage = $state<'idle' | 'scan' | 'codes'>('idle');
	let password = $state('');
	let code = $state('');
	let totpURI = $state('');
	let backupCodes = $state<string[]>([]);
	let replaced = $state(false);
	let pending = $state(false);
	let errorMessage = $state<string>();
	let heading = $state<HTMLElement>();

	/** The key inside the QR code, in groups of four, for typing into the app by hand. */
	const manualKey = $derived(
		totpURI
			? (new URL(totpURI).searchParams.get('secret') ?? '').replace(/(.{4})(?=.)/g, '$1 ')
			: ''
	);

	/** Each new stage replaces what had focus, so focus moves to the stage's heading. */
	const focusOnMount = (node: HTMLElement) => node.focus();

	async function run(action: () => Promise<{ error: { status: number; code?: string } | null }>) {
		pending = true;
		errorMessage = undefined;
		const { error } = await action();
		pending = false;
		if (error) errorMessage = authErrorMessage(error);
		return !error;
	}

	async function setUp(event: SubmitEvent) {
		event.preventDefault();
		let uri = '';
		let codes: string[] = [];
		const ok = await run(async () => {
			const { data, error } = await authClient.twoFactor.enable({ password });
			if (data && 'totpURI' in data && data.totpURI) {
				uri = data.totpURI;
				codes = data.backupCodes ?? [];
			}
			return { error };
		});
		if (!ok || !uri) return;
		password = '';
		totpURI = uri;
		backupCodes = codes;
		replaced = false;
		stage = 'scan';
	}

	async function turnOn(event: SubmitEvent) {
		event.preventDefault();
		const ok = await run(() => authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') }));
		if (!ok) return;
		code = '';
		totpURI = '';
		stage = 'codes';
		showToast(m.two_factor_turned_on());
		await invalidateAll();
	}

	async function manage(event: SubmitEvent) {
		event.preventDefault();
		const action = (event.submitter as HTMLButtonElement | null)?.value;

		if (action === 'codes') {
			let codes: string[] = [];
			const ok = await run(async () => {
				const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
				codes = data?.backupCodes ?? [];
				return { error };
			});
			if (!ok) return;
			password = '';
			backupCodes = codes;
			replaced = true;
			stage = 'codes';
			return;
		}

		const ok = await run(() => authClient.twoFactor.disable({ password }));
		if (!ok) return;
		password = '';
		showToast(m.two_factor_turned_off());
		await invalidateAll();
	}

	async function backToStart() {
		stage = 'idle';
		code = '';
		totpURI = '';
		backupCodes = [];
		errorMessage = undefined;
		await tick();
		heading?.focus();
	}

	async function copyCodes() {
		await navigator.clipboard.writeText(backupCodes.join('\n'));
		showToast(m.two_factor_backup_copied());
	}
</script>

<section aria-labelledby="two-factor-heading" class="card">
	<div class="card-header">
		<h2
			id="two-factor-heading"
			bind:this={heading}
			tabindex="-1"
			class="section-title flex items-center gap-2"
		>
			<ShieldCheck class="size-4 text-fg-subtle" aria-hidden="true" />
			{m.two_factor_title()}
		</h2>
		{#if enabled}<Badge tone="success">{m.two_factor_on()}</Badge>{/if}
	</div>

	<div class="card-body space-y-4">
		<FormMessage kind="error" message={errorMessage} />

		{#if stage === 'scan'}
			<ol class="space-y-5 text-sm">
				<li class="space-y-3">
					<h3 class="font-medium" tabindex="-1" {@attach focusOnMount}>
						1. {m.two_factor_step_scan()}
					</h3>
					<div class="flex flex-wrap items-start gap-5">
						<QrCode value={totpURI} label={m.two_factor_qr_label()} />
						<div class="max-w-xs space-y-1.5">
							<p class="text-fg-muted">{m.two_factor_manual_key()}</p>
							<p class="font-mono select-all">{manualKey}</p>
						</div>
					</div>
				</li>
				<li class="space-y-3">
					<h3 class="font-medium">2. {m.two_factor_step_code()}</h3>
					<form method="POST" onsubmit={turnOn} class="max-w-xs space-y-4">
						<Field
							label={m.two_factor_code()}
							name="code"
							inputmode="numeric"
							autocomplete="one-time-code"
							required
							bind:value={code}
						/>
						<div class="flex gap-2">
							<button type="submit" class="btn btn-primary" disabled={pending}>
								{m.two_factor_turn_on()}
							</button>
							<button type="button" class="btn btn-secondary" onclick={backToStart}>
								{m.common_cancel()}
							</button>
						</div>
					</form>
				</li>
			</ol>
		{:else if stage === 'codes'}
			<div class="space-y-3">
				<h3 class="text-sm font-medium" tabindex="-1" {@attach focusOnMount}>
					{m.two_factor_backup_title()}
				</h3>
				<p class="text-sm text-fg-muted">
					{#if replaced}{m.two_factor_backup_replaced()}{/if}
					{m.two_factor_backup_intro()}
				</p>
				<ul
					aria-label={m.two_factor_backup_list()}
					class="grid max-w-sm grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-border bg-canvas p-4 font-mono text-sm"
				>
					{#each backupCodes as backupCode (backupCode)}
						<li>{backupCode}</li>
					{/each}
				</ul>
				<div class="flex flex-wrap gap-2">
					<button type="button" class="btn btn-secondary" onclick={copyCodes}>
						<Copy class="size-4" aria-hidden="true" />
						{m.two_factor_backup_copy()}
					</button>
					<button type="button" class="btn btn-primary" onclick={backToStart}>
						{m.two_factor_backup_done()}
					</button>
				</div>
			</div>
		{:else if enabled}
			<p class="text-sm text-fg-muted">{m.two_factor_on_intro()}</p>
			<form method="POST" onsubmit={manage} class="max-w-md space-y-4">
				<Field
					label={m.account_current_password()}
					name="password"
					type="password"
					autocomplete="current-password"
					required
					hint={m.two_factor_manage_hint()}
					bind:value={password}
				/>
				<div class="flex flex-wrap gap-2">
					<button type="submit" value="codes" class="btn btn-secondary" disabled={pending}>
						{m.two_factor_new_codes()}
					</button>
					<button
						type="submit"
						value="off"
						class="btn btn-ghost text-danger hover:text-danger"
						disabled={pending}
					>
						{m.two_factor_turn_off()}
					</button>
				</div>
			</form>
		{:else}
			<p class="text-sm text-fg-muted">{m.two_factor_off_intro()}</p>
			<form method="POST" onsubmit={setUp} class="max-w-md space-y-4">
				<Field
					label={m.account_current_password()}
					name="password"
					type="password"
					autocomplete="current-password"
					required
					bind:value={password}
				/>
				<button type="submit" class="btn btn-primary" disabled={pending}>
					{m.two_factor_set_up()}
				</button>
			</form>
		{/if}
	</div>
</section>
