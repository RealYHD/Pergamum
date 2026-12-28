<script lang="ts">
	import type { PageProps } from './$types';
	import type { TokenSummary } from '#lib/api.js';
	import * as api from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';

	let { data }: PageProps = $props();
	let tokens = $state<TokenSummary[]>(data.tokens);
	let newName = $state('');
	let plaintext = $state<string | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);

	async function refresh() {
		const res = await api.listTokens();
		tokens = res.tokens;
	}

	async function create() {
		const name = newName.trim();
		if (!name) return;
		busy = true;
		error = null;
		try {
			const created = await api.createToken(name);
			plaintext = created.plaintext;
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
			is shown once at creation; only a hash is stored server-side.
		</p>
		<div class="flex flex-wrap gap-2">
			<Input
				data-testid="settings-token-create-input"
				bind:value={newName}
				placeholder="Token name (e.g. desktop browser)"
				class="max-w-xs"
			/>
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
					</span>
					<button data-testid="settings-token-revoke" onclick={() => revoke(t.id)}>Revoke</button>
				</li>
			{/each}
		</ul>
	</section>
</main>
