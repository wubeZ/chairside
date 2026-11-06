<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import FormMessage from '#lib/components/FormMessage.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const isOwner = $derived(data.role === 'owner');
	const dateFormat = $derived(
		new Intl.DateTimeFormat(data.company.locale, { dateStyle: 'medium' })
	);
</script>

<svelte:head>
	<title>{m.team_title()} - {m.app_name()}</title>
</svelte:head>

<h1 class="page-title mb-4">{m.team_title()}</h1>

<section aria-labelledby="members-heading" class="max-w-3xl">
	<h2 id="members-heading" class="section-title mb-2">{m.team_members()}</h2>
	<div class="overflow-x-auto">
		<table class="data-table">
			<thead>
				<tr>
					<th scope="col">{m.team_member()}</th>
					<th scope="col">{m.field_email()}</th>
					<th scope="col">{m.team_role()}</th>
					{#if isOwner}<th scope="col">{m.team_actions()}</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each data.members as member (member.id)}
					<tr>
						<td>
							{member.name}
							{#if member.userId === data.user.id}
								<span class="text-neutral-600">{m.team_you()}</span>
							{/if}
						</td>
						<td>{member.email}</td>
						<td>{member.role === 'owner' ? m.team_role_owner() : m.team_role_admin()}</td>
						{#if isOwner}
							<td>
								{#if member.role === 'admin'}
									<form
										method="POST"
										action="?/remove"
										use:enhance={({ cancel }) => {
											if (!confirm(m.team_remove_confirm({ name: member.name }))) cancel();
										}}
									>
										<input type="hidden" name="id" value={member.id} />
										<button
											type="submit"
											class="btn btn-danger"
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
	<section aria-labelledby="invite-heading" class="mt-8 max-w-lg">
		<h2 id="invite-heading" class="section-title">{m.team_invite_title()}</h2>
		<p class="mt-1 mb-3 text-sm text-neutral-700">{m.team_invite_intro()}</p>
		<form method="POST" action="?/invite" use:enhance class="space-y-3">
			<FormMessage
				kind="success"
				message={form?.invitedEmail ? m.team_invite_sent({ email: form.invitedEmail }) : undefined}
			/>
			<Field
				label={m.field_email()}
				name="email"
				type="email"
				autocomplete="off"
				required
				error={form?.errors?.email}
			/>
			<button type="submit" class="btn btn-primary">{m.team_invite_submit()}</button>
		</form>
	</section>

	<section aria-labelledby="pending-heading" class="mt-8 max-w-3xl">
		<h2 id="pending-heading" class="section-title mb-2">{m.team_pending()}</h2>
		{#if data.invitations.length === 0}
			<p class="text-sm text-neutral-700">{m.team_pending_none()}</p>
		{:else}
			<div class="overflow-x-auto">
				<table class="data-table">
					<thead>
						<tr>
							<th scope="col">{m.field_email()}</th>
							<th scope="col">{m.team_pending_expires()}</th>
							<th scope="col">{m.team_actions()}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.invitations as invitation (invitation.id)}
							<tr>
								<td>{invitation.email}</td>
								<td>{dateFormat.format(invitation.expiresAt)}</td>
								<td>
									<form method="POST" action="?/revoke" use:enhance>
										<input type="hidden" name="id" value={invitation.id} />
										<button
											type="submit"
											class="btn btn-secondary"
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
