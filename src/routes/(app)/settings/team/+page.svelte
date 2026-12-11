<script lang="ts">
	import { Copy, MailPlus } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import SelectField from '#lib/components/SelectField.svelte';
	import Badge from '#lib/components/ui/Badge.svelte';
	import DemoNotice from '#lib/components/ui/DemoNotice.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { showToast } from '#lib/toast.svelte.ts';
	import { ask } from '#lib/confirm.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const isOwner = $derived(data.role === 'owner');

	const roleLabels = {
		owner: () => m.team_role_owner(),
		admin: () => m.team_role_admin(),
		stylist: () => m.team_role_stylist(),
		manager: () => m.team_role_manager()
	};

	/** Locations shown with a manager's role, and the role's own detail for a stylist. */
	function roleDetail(row: { staffName: string | null; locationNames: string[] }) {
		return row.locationNames.length > 0 ? row.locationNames.join(', ') : (row.staffName ?? '');
	}

	const staffOptions = $derived([
		{ value: '', label: m.team_invite_staff_none() },
		...data.stylists.map((person) => ({ value: person.id, label: person.name }))
	]);
	async function copyLink(link: string | undefined) {
		if (!link) return;
		await navigator.clipboard.writeText(link);
		showToast(m.team_share_copied());
	}

	const dateFormat = $derived(
		new Intl.DateTimeFormat(data.company.locale, { dateStyle: 'medium' })
	);
</script>

<svelte:head>
	<title>{m.team_title()} - {m.app_name()}</title>
</svelte:head>

<Toast message={form?.locationsSaved ? m.team_locations_saved() : undefined} source={form} />
<Toast
	message={form?.twoFactorResetFor
		? m.team_two_factor_reset_done({ name: form.twoFactorResetFor })
		: undefined}
	source={form}
/>

<Toast
	message={form?.invitedEmail
		? form.emailed
			? m.team_invite_sent({ email: form.invitedEmail })
			: m.team_invite_created({ email: form.invitedEmail })
		: undefined}
	source={form}
/>

<PageHeader title={m.team_title()} description={m.team_invite_intro()} />

<div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
	<div class="space-y-6">
		<section aria-labelledby="members-heading" class="card overflow-hidden">
			<div class="card-header">
				<h2 id="members-heading" class="section-title">{m.team_members()}</h2>
			</div>
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.team_member()}</th>
							<th scope="col">{m.field_email()}</th>
							<th scope="col">{m.team_role()}</th>
							{#if isOwner}<th scope="col"><span class="sr-only">{m.team_actions()}</span></th>{/if}
						</tr>
					</thead>
					<tbody>
						{#each data.members as member (member.id)}
							<tr>
								<td class="font-medium">
									{member.name}
									{#if member.userId === data.user.id}
										<span class="font-normal text-fg-muted">{m.team_you()}</span>
									{/if}
									{#if member.twoFactorEnabled}
										<span class="ml-1"><Badge tone="success">{m.team_two_factor_on()}</Badge></span>
									{/if}
								</td>
								<td class="text-fg-muted">{member.email}</td>
								<td>
									<Badge tone={member.role === 'owner' ? 'info' : 'neutral'}>
										{roleLabels[member.role]()}
									</Badge>
									{#if roleDetail(member) && roleDetail(member) !== member.name}
										<span class="ml-1 text-xs text-fg-muted">{roleDetail(member)}</span>
									{/if}
								</td>
								{#if isOwner}
									<td class="text-right">
										{#if member.role === 'manager'}
											<details class="mb-1 inline-block text-left">
												<summary
													class="btn btn-ghost btn-sm"
													aria-label={m.team_change_locations_named({ name: member.name })}
												>
													{m.team_change_locations()}
												</summary>
												<form
													method="POST"
													action="?/setLocations"
													use:enhance
													class="mt-2 space-y-2 rounded-lg border border-border bg-surface p-3"
												>
													<input type="hidden" name="id" value={member.id} />
													<fieldset>
														<legend class="sr-only">
															{m.team_change_locations_named({ name: member.name })}
														</legend>
														{#each data.locations as place (place.id)}
															<label class="flex min-h-9 items-center gap-2 text-sm">
																<input
																	type="checkbox"
																	name="locationId"
																	value={place.id}
																	checked={member.locationIds.includes(place.id)}
																/>
																{place.name}
															</label>
														{/each}
													</fieldset>
													{#if form?.locationsFor === member.id}
														<p role="alert" class="text-sm text-danger">{form.locationsError}</p>
													{/if}
													<button type="submit" class="btn btn-primary btn-sm">
														{m.team_save_locations()}
													</button>
												</form>
											</details>
										{/if}
										{#if member.role !== 'owner' && member.twoFactorEnabled}
											<form
												method="POST"
												action="?/resetTwoFactor"
												use:enhance={async ({ cancel }) => {
													const confirmed = await ask({
														title: m.team_reset_two_factor_confirm({ name: member.name }),
														message: m.team_reset_two_factor_detail(),
														confirmLabel: m.team_reset_two_factor(),
														danger: true
													});
													if (!confirmed) cancel();
												}}
											>
												<input type="hidden" name="id" value={member.id} />
												<button
													type="submit"
													class="btn btn-ghost btn-sm"
													aria-label={m.team_reset_two_factor_named({ name: member.name })}
												>
													{m.team_reset_two_factor()}
												</button>
											</form>
										{/if}
										{#if member.role !== 'owner'}
											<form
												method="POST"
												action="?/remove"
												use:enhance={async ({ cancel }) => {
													const confirmed = await ask({
														title: m.team_remove_confirm({ name: member.name }),
														message: m.team_remove_confirm_detail(),
														confirmLabel: m.team_remove(),
														danger: true
													});
													if (!confirmed) cancel();
												}}
											>
												<input type="hidden" name="id" value={member.id} />
												<button
													type="submit"
													class="btn btn-ghost btn-sm text-danger hover:text-danger"
													aria-label={m.team_remove_named({ name: member.name })}
												>
													{m.team_remove()}
												</button>
											</form>
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		{#if isOwner}
			<section aria-labelledby="pending-heading" class="card overflow-hidden">
				<div class="card-header">
					<h2 id="pending-heading" class="section-title">{m.team_pending()}</h2>
				</div>
				{#if data.invitations.length === 0}
					<p class="card-body text-sm text-fg-muted">{m.team_pending_none()}</p>
				{:else}
					<div class="overflow-x-auto">
						<table class="data-table">
							<thead>
								<tr>
									<th scope="col">{m.field_email()}</th>
									<th scope="col">{m.team_role()}</th>
									<th scope="col">{m.team_pending_expires()}</th>
									<th scope="col"><span class="sr-only">{m.team_actions()}</span></th>
								</tr>
							</thead>
							<tbody>
								{#each data.invitations as invitation (invitation.id)}
									<tr>
										<td>{invitation.email}</td>
										<td class="text-fg-muted">
											{roleLabels[invitation.role]()}{roleDetail(invitation)
												? ` · ${roleDetail(invitation)}`
												: ''}
										</td>
										<td class="text-fg-muted">{dateFormat.format(invitation.expiresAt)}</td>
										<td class="text-right">
											<form method="POST" action="?/revoke" use:enhance>
												<input type="hidden" name="id" value={invitation.id} />
												<button
													type="submit"
													class="btn btn-ghost btn-sm"
													aria-label={m.team_revoke_named({ email: invitation.email })}
												>
													{m.team_revoke()}
												</button>
											</form>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</section>
		{/if}
	</div>

	{#if isOwner}
		<section aria-labelledby="invite-heading" class="card h-fit">
			<div class="card-header">
				<h2 id="invite-heading" class="section-title">{m.team_invite_title()}</h2>
			</div>
			{#if form?.inviteLink}
				<div
					class="border-b border-border bg-canvas p-5"
					aria-labelledby="share-heading"
					role="region"
				>
					<h3 id="share-heading" class="text-sm font-semibold">{m.team_share_title()}</h3>
					<p class="mt-1 text-xs text-fg-muted">
						{form.emailed
							? m.team_share_emailed({ email: form.invitedEmail })
							: m.team_share_manual({ email: form.invitedEmail })}
					</p>
					<label for="invite-link" class="sr-only">{m.team_share_label()}</label>
					<div class="mt-3 flex gap-2">
						<input
							id="invite-link"
							class="input min-w-0 font-mono text-xs"
							readonly
							value={form.inviteLink}
							onfocus={(event) => event.currentTarget.select()}
						/>
						<button
							type="button"
							class="btn btn-secondary shrink-0"
							onclick={() => copyLink(form?.inviteLink)}
						>
							<Copy class="size-4" aria-hidden="true" />
							{m.team_share_copy()}
						</button>
					</div>
					<p class="mt-2 text-xs text-fg-muted">{m.team_share_expiry()}</p>
				</div>
			{/if}
			{#if data.demo}
				<div class="card-body">
					<DemoNotice>{m.demo_team_locked()}</DemoNotice>
				</div>
			{:else}
				<form method="POST" action="?/invite" use:enhance class="card-body space-y-4">
					<Field
						label={m.field_email()}
						name="email"
						type="email"
						autocomplete="off"
						required
						value={form?.values?.email ?? ''}
						error={form?.errors?.email}
					/>
					<SelectField
						label={m.team_role()}
						name="role"
						options={[
							{ value: 'admin', label: m.team_role_admin() },
							{ value: 'manager', label: m.team_role_manager() },
							{ value: 'stylist', label: m.team_role_stylist() }
						]}
						value={form?.values?.role ?? 'admin'}
						error={form?.errors?.role}
					/>
					<fieldset aria-describedby="invite-locations-hint">
						<legend class="label">{m.team_invite_locations()}</legend>
						<p id="invite-locations-hint" class="mt-0.5 text-xs text-fg-muted">
							{m.team_invite_locations_hint()}
						</p>
						<div class="mt-2 space-y-1">
							{#each data.locations as place (place.id)}
								<label class="flex min-h-9 items-center gap-2 text-sm">
									<input
										type="checkbox"
										name="locationId"
										value={place.id}
										checked={form?.checked?.includes(place.id) ?? false}
									/>
									{place.name}
								</label>
							{/each}
						</div>
						{#if form?.errors?.locationIds}
							<p role="alert" class="mt-1.5 text-sm text-danger">{form.errors.locationIds}</p>
						{/if}
					</fieldset>
					<SelectField
						label={m.team_invite_staff()}
						name="staffId"
						hint={data.stylists.length === 0
							? m.team_invite_staff_empty()
							: m.team_invite_staff_hint()}
						options={staffOptions}
						value={form?.values?.staffId ?? ''}
						error={form?.errors?.staffId}
					/>
					<button type="submit" class="btn btn-primary w-full">
						<MailPlus class="size-4" aria-hidden="true" />
						{m.team_invite_submit()}
					</button>
				</form>
			{/if}
		</section>
	{/if}
</div>
