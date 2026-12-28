<script lang="ts">
	import type { ReferenceInput, TagSummary } from '#lib/api.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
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

	const label = 'grid gap-1.5 text-sm font-medium';
	const subtle = 'text-sm text-muted-foreground underline-offset-2 hover:underline';
</script>

<form class="max-w-4xl space-y-4 p-6">
	<div class="grid gap-3 md:grid-cols-3">
		<label class={label}>
			Citation key
			<Input data-testid="editor-key" bind:value={v.citationKey} />
		</label>
		<label class={label}>
			Type
			<Input data-testid="editor-type" bind:value={v.entryType} />
		</label>
		<label class={label}>
			Title
			<Input data-testid="editor-title" bind:value={v.title} />
		</label>
		<label class="grid gap-1.5 text-sm font-medium md:col-span-3">
			Abstract
			<Textarea data-testid="editor-abstract" bind:value={v.abstract} rows={3} class="resize-y" />
		</label>
	</div>

	<div class="grid gap-2">
		<span class="text-sm font-medium">Authors</span>
		<button type="button" data-testid="author-add" onclick={addAuthor} class={subtle}>
			Add author
		</button>
		{#each authors.keys() as i (i)}
			<div data-testid="author-row" class="flex gap-2">
				<Input bind:value={authors[i]} class="flex-1" />
				<button type="button" onclick={() => removeAuthor(i)} class={subtle}>remove</button>
			</div>
		{/each}
	</div>

	<div class="grid grid-cols-2 gap-2">
		<Input placeholder="year" type="number" bind:value={v.year} />
		<Input placeholder="date" bind:value={v.date} />
		<Input placeholder="journal" bind:value={v.journal} />
		<Input placeholder="booktitle" bind:value={v.booktitle} />
		<Input placeholder="publisher" bind:value={v.publisher} />
		<Input placeholder="volume" bind:value={v.volume} />
		<Input placeholder="issue" bind:value={v.issue} />
		<Input placeholder="pages" bind:value={v.pages} />
		<Input placeholder="edition" bind:value={v.edition} />
		<Input placeholder="doi" bind:value={v.doi} />
		<Input placeholder="url" bind:value={v.url} />
		<Input placeholder="isbn" bind:value={v.isbn} />
		<Input placeholder="issn" bind:value={v.issn} />
		<Input placeholder="keywords" bind:value={v.keywords} />
		<Input placeholder="language" bind:value={v.language} />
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
				<Input
					value={k}
					oninput={(e) => updateExtra(k, (e.currentTarget as HTMLInputElement).value, extra[k])}
					class="flex-1"
				/>
				<Input
					value={extra[k]}
					oninput={(e) => updateExtra(k, k, (e.currentTarget as HTMLInputElement).value)}
					class="flex-1"
				/>
				<button type="button" onclick={() => removeExtra(k)} class={subtle}>remove</button>
			</div>
		{/each}
	</div>
</form>
