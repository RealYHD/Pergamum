<script lang="ts">
	import type { PageProps } from './$types';
	import type { TokenSummary } from '#lib/api.js';
	import * as api from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/components/ui/select/index.js';

	/** Token rows carry Phase 4 scoping; #lib/api.js's summary predates it. */
	type TokenRow = TokenSummary & { libraryId: string | null; maxRole: string };
	type LibraryOption = { id: string; name: string; role: string };
	type MaxRoleOption = 'full' | 'owner' | 'editor' | 'viewer';

	const ALL_LIBRARIES = '__all__';
	const MAX_ROLES: MaxRoleOption[] = ['full', 'owner', 'editor', 'viewer'];

	let { data }: PageProps = $props();
	let tokens = $state<TokenRow[]>(data.tokens);
	let libraries = $state<LibraryOption[]>(data.libraries);
	let newName = $state('');
	let libraryId = $state<string>(ALL_LIBRARIES);
	let maxRole = $state<MaxRoleOption>('full');
	let plaintext = $state<string | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);

	function libraryName(id: string | null): string {
		if (!id) return 'All libraries';
		return libraries.find((lib) => lib.id === id)?.name ?? 'Unknown library';
	}

	async function refresh() {
		const res = await api.listTokens();
		tokens = res.tokens as TokenRow[];
	}

	async function create() {
		const name = newName.trim();
		if (!name) return;
		busy = true;
		error = null;
		try {
			// POST /api/tokens accepts the Phase 4 scoping fields directly (#lib/api.js
			// predates them, so this page owns the request shape).
			const res = await fetch('/api/tokens', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name,
					libraryId: libraryId === ALL_LIBRARIES ? null : libraryId,
					maxRole
				})
			});
			const body = (await res.json().catch(() => null)) as { error?: string } | null;
			if (!res.ok) throw new Error(body?.error ?? `create failed (${res.status})`);
			plaintext = body && 'plaintext' in body ? (body as { plaintext: string }).plaintext : null;
			newName = '';
			await refresh();
		} catch (err) {
			error = err instanceof Error ? err.message : 'create failed';
		} finally {
			busy = false;
		}
	}

	async function revoke(id: string) {
		error = null;
		try {
			await api.revokeToken(id);
			await refresh();
		} catch (err) {
			error = err instanceof Error ? err.message : 'revoke failed';
		}
	}
</script>

<main class="mx-auto max-w-2xl space-y-4 p-6">
	<h1 class="text-2xl font-semibold">Settings</h1>

	<section class="space-y-2">
		<h2 class="font-medium">Personal access tokens</h2>
		<p class="text-sm text-muted-foreground">
			Tokens authenticate the browser extension and, later, the LibreOffice extension. The plaintext
			is shown once at creation; only a hash is stored server-side. A token can be limited to one
			library with a maximum role.
		</p>
		<div class="flex flex-wrap gap-2">
			<Input
				data-testid="settings-token-create-input"
				bind:value={newName}
				placeholder="Token name (e.g. desktop browser)"
				class="max-w-xs"
			/>
			<Select
				type="single"
				value={libraryId}
				onValueChange={(v: string) => {
					libraryId = v;
					// A library-less token is unrestricted, so its role is fixed at 'full'.
					if (v === ALL_LIBRARIES) maxRole = 'full';
				}}
			>
				<SelectTrigger data-testid="settings-token-library" class="w-56">
					<SelectValue placeholder="All libraries (unrestricted)" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={ALL_LIBRARIES}>All libraries (unrestricted)</SelectItem>
					{#each libraries as lib (lib.id)}
						<SelectItem value={lib.id}>{lib.name}</SelectItem>
					{/each}
				</SelectContent>
			</Select>
			<Select
				type="single"
				value={maxRole}
				disabled={libraryId === ALL_LIBRARIES}
				onValueChange={(v: string) => (maxRole = v as MaxRoleOption)}
			>
				<SelectTrigger data-testid="settings-token-role" class="w-36">
					<SelectValue placeholder="Max role" />
				</SelectTrigger>
				<SelectContent>
					{#each MAX_ROLES as role (role)}
						<SelectItem value={role}>{role}</SelectItem>
					{/each}
				</SelectContent>
			</Select>
			<Button data-testid="settings-token-create-submit" onclick={create} disabled={busy} size="sm">
				Create
			</Button>
		</div>
		{#if plaintext}
			<p data-testid="settings-token-plaintext" class="border p-2 font-mono text-sm">
				{plaintext}
			</p>
		{/if}
		{#if error}
			<p class="text-sm text-destructive">{error}</p>
		{/if}
		<ul class="space-y-1">
			{#each tokens as t (t.id)}
				<li
					data-testid="settings-token-row"
					data-id={t.id}
					class="flex items-center justify-between gap-2 border p-2"
				>
					<span>
						{t.name}
						<span class="text-xs text-muted-foreground">({t.prefix}…)</span>
						<span class="text-xs text-muted-foreground">
							created {new Date(t.createdAt).toISOString().slice(0, 10)}
						</span>
						<span data-testid="settings-token-scope" class="text-xs text-muted-foreground">
							{libraryName(t.libraryId)} · {t.maxRole}
						</span>
					</span>
					<button data-testid="settings-token-revoke" onclick={() => revoke(t.id)}>Revoke</button>
				</li>
			{/each}
		</ul>
	</section>
</main>
