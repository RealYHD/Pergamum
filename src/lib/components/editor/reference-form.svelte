<script lang="ts">
	import type { ReferenceInput, TagSummary } from '#lib/api.js';
	import TagPicker from './tag-picker.svelte';

	let {
		tags,
		value,
		onChange
	}: {
		tags: TagSummary[];
		value: ReferenceInput;
		onChange: (v: ReferenceInput) => void;
	} = $props();

	let v = $state<ReferenceInput>({ ...value });
	if (!v.tagIds) v.tagIds = [];
	$effect(() => {
		onChange(v);
	});

	let authors = $state<string[]>(v.authors ?? []);
	let extra = $state<Record<string, string>>(v.extra ?? {});

	$effect(() => {
		v.authors = authors;
		v.extra = extra;
	});

	function addAuthor() {
		authors = [...authors, ''];
	}
	function removeAuthor(i: number) {
		authors = authors.filter((_, idx) => idx !== i);
	}

	function addExtra() {
		extra = { ...extra, '': '' };
	}
	function removeExtra(key: string) {
		const rest: Record<string, string> = {};
		for (const [k, val] of Object.entries(extra)) if (k !== key) rest[k] = val;
		extra = rest;
	}
	function updateExtra(oldKey: string, newKey: string, val: string) {
		const rest: Record<string, string> = {};
		for (const [k, v] of Object.entries(extra)) if (k !== oldKey) rest[k] = v;
		extra = { ...rest, [newKey]: val };
	}

	const field =
		'w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
	const label = 'grid gap-1.5 text-sm font-medium';
	const subtle = 'text-sm text-muted-foreground underline-offset-2 hover:underline';
</script>

<form class="max-w-4xl space-y-4 p-6">
	<div class="grid gap-3 md:grid-cols-3">
		<label class={label}>
			Citation key
			<input data-testid="editor-key" bind:value={v.citationKey} class={field} />
		</label>
		<label class={label}>
			Type
			<input data-testid="editor-type" bind:value={v.entryType} class={field} />
		</label>
		<label class={label}>
			Title
			<input data-testid="editor-title" bind:value={v.title} class={field} />
		</label>
		<label class="grid gap-1.5 text-sm font-medium md:col-span-3">
			Abstract
			<textarea
				data-testid="editor-abstract"
				bind:value={v.abstract}
				rows="3"
				class="{field} resize-y"></textarea>
		</label>
	</div>

	<div class="grid gap-2">
		<span class="text-sm font-medium">Authors</span>
		<button type="button" data-testid="author-add" onclick={addAuthor} class={subtle}>
			Add author
		</button>
		{#each authors.keys() as i (i)}
			<div data-testid="author-row" class="flex gap-2">
				<input bind:value={authors[i]} class="{field} flex-1" />
				<button type="button" onclick={() => removeAuthor(i)} class={subtle}>remove</button>
			</div>
		{/each}
	</div>

	<div class="grid grid-cols-2 gap-2">
		<input placeholder="year" type="number" bind:value={v.year} class={field} />
		<input placeholder="date" bind:value={v.date} class={field} />
		<input placeholder="journal" bind:value={v.journal} class={field} />
		<input placeholder="booktitle" bind:value={v.booktitle} class={field} />
		<input placeholder="publisher" bind:value={v.publisher} class={field} />
		<input placeholder="volume" bind:value={v.volume} class={field} />
		<input placeholder="issue" bind:value={v.issue} class={field} />
		<input placeholder="pages" bind:value={v.pages} class={field} />
		<input placeholder="edition" bind:value={v.edition} class={field} />
		<input placeholder="doi" bind:value={v.doi} class={field} />
		<input placeholder="url" bind:value={v.url} class={field} />
		<input placeholder="isbn" bind:value={v.isbn} class={field} />
		<input placeholder="issn" bind:value={v.issn} class={field} />
		<input placeholder="keywords" bind:value={v.keywords} class={field} />
		<input placeholder="language" bind:value={v.language} class={field} />
	</div>

	<label class="grid gap-1.5 text-sm font-medium">
		Tags
		<TagPicker {tags} bind:selected={v.tagIds} />
	</label>

	<div class="grid gap-2">
		<span class="text-sm font-medium">Extra</span>
		<button type="button" data-testid="extra-add" onclick={addExtra} class={subtle}>
			Add extra
		</button>
		{#each Object.entries(extra) as [k] (k)}
			<div data-testid="extra-row" class="flex gap-2">
				<input
					value={k}
					oninput={(e) => updateExtra(k, (e.target as HTMLInputElement).value, extra[k])}
					class="{field} flex-1"
				/>
				<input
					value={extra[k]}
					oninput={(e) => updateExtra(k, k, (e.target as HTMLInputElement).value)}
					class="{field} flex-1"
				/>
				<button type="button" onclick={() => removeExtra(k)} class={subtle}>remove</button>
			</div>
		{/each}
	</div>
</form>
