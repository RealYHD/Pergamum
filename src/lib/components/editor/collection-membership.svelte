<script lang="ts">
	import * as api from '#lib/api.js';
	import type { CollectionSummary } from '#lib/api.js';

	let { collections, referenceId }: { collections: CollectionSummary[]; referenceId: string } =
		$props();

	let membership = $state<Record<string, boolean>>({});

	async function check(id: string) {
		const res = await api.listCollectionReferences(id);
		const found = res.members.some((m) => m.reference.id === referenceId);
		membership[id] = found;
	}

	$effect(() => {
		for (const c of collections) void check(c.id);
	});

	async function add(id: string) {
		await api.addReferenceToCollection(id, referenceId);
		membership[id] = true;
	}

	async function remove(id: string) {
		await api.removeReferenceFromCollection(id, referenceId);
		membership[id] = false;
	}
</script>

<div class="space-y-2">
	{#each collections as c (c.id)}
		<div class="flex items-center justify-between">
			<span data-testid="collection-option">{c.name}</span>
			{#if membership[c.id]}
				<button data-testid="collection-add" onclick={() => remove(c.id)}>remove</button>
			{:else}
				<button data-testid="collection-add" onclick={() => add(c.id)}>add</button>
			{/if}
		</div>
	{/each}
</div>
