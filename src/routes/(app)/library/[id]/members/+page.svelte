<script lang="ts">
	import type { PageProps } from './$types';
	import * as api from '#lib/api.js';
	import { invalidateAll } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/components/ui/select/index.js';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '#lib/components/ui/table/index.js';

	let { data }: PageProps = $props();

	// Owner controls: role selects, removal, invites are owner-only.
	const isOwner = $derived(data.role === 'owner');
	// Library name from the layout data; 'Library' when the id is unknown.
	const libraryName = $derived(
		data.libraries.find((entry) => entry.id === data.libraryId)?.name ?? 'Library'
	);

	// Parent-owned mutation state (no $effect sync anywhere below).
	let actionError = $state<string | null>(null);
	let actionErrorCode = $state<string | null>(null);
	let inviteEmail = $state('');
	let inviteRole = $state<'editor' | 'viewer'>('viewer');

	function showError(err: unknown) {
		actionError = err instanceof Error ? err.message : 'Something went wrong.';
		actionErrorCode = err instanceof api.ApiError ? `HTTP ${err.status}` : null;
	}

	function clearError() {
		actionError = null;
		actionErrorCode = null;
	}

	// Server load rows carry Date objects (not JSON strings), so mutation
	// helpers take minimal structural shapes instead of api.ts's wire types.
	function formatDate(value: string | Date): string {
		return (value instanceof Date ? value.toISOString() : value).slice(0, 10);
	}

	async function changeRole(
		member: { userId: string; role: 'owner' | 'editor' | 'viewer' },
		role: 'editor' | 'viewer'
	) {
		if (role === member.role) return;
		try {
			await api.setMemberRole(data.libraryId, member.userId, role);
			clearError();
			await invalidateAll();
		} catch (err) {
			showError(err);
		}
	}

	async function removeMemberRow(member: { userId: string; name: string }) {
		if (!confirm(`Remove ${member.name} from this library?`)) return;
		try {
			await api.removeMember(data.libraryId, member.userId);
			clearError();
			await invalidateAll();
		} catch (err) {
			showError(err);
		}
	}

	async function submitInvite() {
		const email = inviteEmail.trim();
		if (!email) return;
		try {
			await api.createInvite(data.libraryId, { email, role: inviteRole });
			inviteEmail = '';
			clearError();
			await invalidateAll();
		} catch (err) {
			showError(err);
		}
	}

	async function revokeInviteRow(invite: { id: string }) {
		try {
			await api.revokeInvite(data.libraryId, invite.id);
			clearError();
			await invalidateAll();
		} catch (err) {
			showError(err);
		}
	}
</script>

<div class="mx-auto max-w-6xl px-4 py-6">
	<h1 class="mb-1 text-2xl font-bold">Members</h1>
	<p data-testid="library-name" class="mb-4 text-muted-foreground">{libraryName}</p>

	{#if actionError}
		<div
			data-testid="library-error"
			role="alert"
			class="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
		>
			<p>{actionError}</p>
			{#if actionErrorCode}
				<p data-testid="library-error-code" class="font-mono text-xs">{actionErrorCode}</p>
			{/if}
		</div>
	{/if}

	<div class="mb-6 overflow-x-auto">
		<Table class="w-full min-w-[36rem]">
			<TableHeader>
				<TableRow>
					<TableHead>Name</TableHead>
					<TableHead>Email</TableHead>
					<TableHead class="w-[8rem]">Role</TableHead>
					<TableHead class="w-[8rem]">Joined</TableHead>
					{#if isOwner}
						<TableHead class="w-[10rem]">Actions</TableHead>
					{/if}
				</TableRow>
			</TableHeader>
			<TableBody>
				{#each data.members as member (member.userId)}
					<TableRow data-testid="member-row" data-user-id={member.userId}>
						<TableCell><div class="truncate" title={member.name}>{member.name}</div></TableCell>
						<TableCell><div class="truncate" title={member.email}>{member.email}</div></TableCell>
						<TableCell>
							{#if isOwner && member.role !== 'owner'}
								<Select
									type="single"
									value={member.role}
									onValueChange={(v: string | null) => {
										if (v === 'editor' || v === 'viewer') void changeRole(member, v);
									}}
								>
									<SelectTrigger data-testid="member-role" class="w-28">
										<SelectValue placeholder="Role" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="editor">editor</SelectItem>
										<SelectItem value="viewer">viewer</SelectItem>
									</SelectContent>
								</Select>
							{:else}
								{member.role}
							{/if}
						</TableCell>
						<TableCell>{formatDate(member.createdAt)}</TableCell>
						{#if isOwner}
							<TableCell>
								{#if member.role !== 'owner'}
									<Button
										variant="outline"
										size="sm"
										data-testid="member-remove"
										onclick={() => removeMemberRow(member)}
									>
										Remove
									</Button>
								{/if}
							</TableCell>
						{/if}
					</TableRow>
				{:else}
					<TableRow>
						<TableCell colspan={isOwner ? 5 : 4} class="py-6 text-center text-muted-foreground">
							No members yet.
						</TableCell>
					</TableRow>
				{/each}
			</TableBody>
		</Table>
	</div>

	{#if isOwner}
		<h2 class="mb-2 text-lg font-semibold">Invite someone</h2>
		<form
			class="mb-6 flex flex-wrap items-center gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void submitInvite();
			}}
		>
			<Input
				data-testid="invite-email"
				type="email"
				bind:value={inviteEmail}
				placeholder="email@example.com"
				class="w-64"
			/>
			<Select
				type="single"
				value={inviteRole}
				onValueChange={(v: string | null) => {
					if (v === 'editor' || v === 'viewer') inviteRole = v;
				}}
			>
				<SelectTrigger data-testid="invite-role" class="w-28">
					<SelectValue placeholder="Role" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="editor">editor</SelectItem>
					<SelectItem value="viewer">viewer</SelectItem>
				</SelectContent>
			</Select>
			<Button type="submit" size="sm" data-testid="invite-submit">Invite</Button>
		</form>

		<h2 class="mb-2 text-lg font-semibold">Pending invites</h2>
		<div class="overflow-x-auto">
			<Table class="w-full min-w-[36rem]">
				<TableHeader>
					<TableRow>
						<TableHead>Email</TableHead>
						<TableHead class="w-[8rem]">Role</TableHead>
						<TableHead class="w-[8rem]">Expires</TableHead>
						<TableHead class="w-[8rem]">Actions</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each data.invites as invite (invite.id)}
						<TableRow data-testid="invite-row" data-invite-id={invite.id}>
							<TableCell><div class="truncate" title={invite.email}>{invite.email}</div></TableCell>
							<TableCell>{invite.role}</TableCell>
							<TableCell>{formatDate(invite.expiresAt)}</TableCell>
							<TableCell>
								<Button
									variant="outline"
									size="sm"
									data-testid="invite-revoke"
									onclick={() => revokeInviteRow(invite)}
								>
									Revoke
								</Button>
							</TableCell>
						</TableRow>
					{:else}
						<TableRow>
							<TableCell colspan={4} class="py-6 text-center text-muted-foreground">
								No pending invites.
							</TableCell>
						</TableRow>
					{/each}
				</TableBody>
			</Table>
		</div>
	{/if}
</div>
