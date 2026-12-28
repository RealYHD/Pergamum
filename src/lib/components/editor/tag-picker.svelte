<script lang="ts">
	import type { TagSummary } from '#lib/api.js';

	let {
		tags,
		selected = $bindable<string[] | undefined>([])
	}: { tags: TagSummary[]; selected: string[] | undefined } = $props();

	function toggle(id: string, checked: boolean) {
		const sel = selected ?? [];
		if (checked) {
			if (!sel.includes(id)) selected = [...sel, id];
		} else {
			selected = sel.filter((x) => x !== id);
		}
	}
</script>

<div class="flex flex-wrap gap-2">
	{#each tags as t (t.id)}
		<label class="flex items-center gap-2 rounded border px-2 py-1 text-sm">
			<input
				type="checkbox"
				data-testid="tag-option"
				checked={(selected ?? []).includes(t.id)}
				onchange={(e) => toggle(t.id, (e.target as HTMLInputElement).checked)}
			/>
			<span style:color={t.color ?? undefined}>{t.name}</span>
		</label>
	{/each}
</div>
