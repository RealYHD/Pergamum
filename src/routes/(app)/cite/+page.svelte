<script lang="ts">
	import type { PageProps } from './$types';
	import { SvelteSet } from 'svelte/reactivity';
	import * as api from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/components/ui/select/index.js';

	let { data }: PageProps = $props();

	let style = $state(data.styles[0]?.id ?? 'apa');
	let selected = new SvelteSet<string>();
	let citations = $state<string[]>([]);
	let bibliography = $state<string[]>([]);
	let error = $state<string | null>(null);
	let busy = $state(false);

	function toggle(id: string) {
		if (selected.has(id)) selected.delete(id);
		else selected.add(id);
	}

	async function render() {
		const keys = data.references
			.filter((reference) => selected.has(reference.id))
			.map((reference) => reference.citationKey);
		if (keys.length === 0) {
			error = 'select at least one reference';
			return;
		}
		busy = true;
		error = null;
		try {
			const result = await api.renderCitations(keys, style);
			citations = result.citations;
			bibliography = result.bibliography;
		} catch (err) {
			error = err instanceof Error ? err.message : 'render failed';
			citations = [];
			bibliography = [];
		} finally {
			busy = false;
		}
	}
</script>

<main class="mx-auto max-w-3xl space-y-4 p-6">
	<h1 class="text-2xl font-semibold">Cite</h1>
	<p class="text-sm text-muted-foreground">
		Pick references and a style to render in-text citations and a bibliography. The same engine
		powers document integration later.
	</p>

	<div class="grid gap-1.5 text-sm">
		<span class="font-medium">Style</span>
		<Select
			value={style as unknown as string[]}
			onValueChange={(v: string | string[]) => (style = String(v))}
		>
			<SelectTrigger data-testid="cite-style" class="w-full sm:w-72">
				<SelectValue placeholder="Style" />
			</SelectTrigger>
			<SelectContent>
				{#each data.styles as s (s.id)}
					<SelectItem value={s.id}>{s.title} ({s.id})</SelectItem>
				{/each}
			</SelectContent>
		</Select>
	</div>

	<ul class="space-y-1">
		{#each data.references as r (r.id)}
			<li>
				<label class="flex items-center gap-2 text-sm">
					<input
						data-testid="cite-item"
						data-id={r.id}
						type="checkbox"
						checked={selected.has(r.id)}
						onchange={() => toggle(r.id)}
					/>
					<span class="font-mono text-xs">{r.citationKey}</span>
					<span>{r.title ?? ''}</span>
				</label>
			</li>
		{/each}
	</ul>

	<Button data-testid="cite-render" onclick={render} disabled={busy} variant="outline">
		Render
	</Button>
	{#if error}
		<p class="text-sm text-destructive">{error}</p>
	{/if}

	{#if citations.length > 0}
		<section class="space-y-1">
			<h2 class="font-medium">In-text citations</h2>
			{#each citations as citation (citation)}
				<p data-testid="cite-citation" class="font-mono text-sm">{citation}</p>
			{/each}
		</section>
	{/if}
	{#if bibliography.length > 0}
		<section class="space-y-1">
			<h2 class="font-medium">Bibliography</h2>
			{#each bibliography as entry (entry)}
				<p data-testid="cite-entry" class="text-sm">{entry}</p>
			{/each}
		</section>
	{/if}
</main>
