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
</script>

<form class="space-y-4">
	<label>
		Citation key
		<input data-testid="editor-key" bind:value={v.citationKey} class="border" />
	</label>
	<label>
		Type
		<input data-testid="editor-type" bind:value={v.entryType} class="border" />
	</label>
	<label>
		Title
		<input data-testid="editor-title" bind:value={v.title} class="border" />
	</label>
	<label>
		Abstract
		<textarea data-testid="editor-abstract" bind:value={v.abstract} class="border"></textarea>
	</label>

	<div>
		<span class="font-medium">Authors</span>
		<button type="button" data-testid="author-add" onclick={addAuthor}>Add author</button>
		{#each authors.keys() as i (i)}
			<div data-testid="author-row" class="gap-2 flex">
				<input bind:value={authors[i]} class="border" />
				<button type="button" onclick={() => removeAuthor(i)}>remove</button>
			</div>
		{/each}
	</div>

	<div class="gap-2 grid grid-cols-2">
		<input placeholder="year" type="number" bind:value={v.year} class="border" />
		<input placeholder="date" bind:value={v.date} class="border" />
		<input placeholder="journal" bind:value={v.journal} class="border" />
		<input placeholder="booktitle" bind:value={v.booktitle} class="border" />
		<input placeholder="publisher" bind:value={v.publisher} class="border" />
		<input placeholder="volume" bind:value={v.volume} class="border" />
		<input placeholder="issue" bind:value={v.issue} class="border" />
		<input placeholder="pages" bind:value={v.pages} class="border" />
		<input placeholder="edition" bind:value={v.edition} class="border" />
		<input placeholder="doi" bind:value={v.doi} class="border" />
		<input placeholder="url" bind:value={v.url} class="border" />
		<input placeholder="isbn" bind:value={v.isbn} class="border" />
		<input placeholder="issn" bind:value={v.issn} class="border" />
		<input placeholder="keywords" bind:value={v.keywords} class="border" />
		<input placeholder="language" bind:value={v.language} class="border" />
	</div>

	<label>
		Tags
		<TagPicker {tags} bind:selected={v.tagIds} />
	</label>

	<div>
		<span class="font-medium">Extra</span>
		<button type="button" data-testid="extra-add" onclick={addExtra}>Add extra</button>
		{#each Object.entries(extra) as [k] (k)}
			<div data-testid="extra-row" class="gap-2 flex">
				<input
					value={k}
					oninput={(e) => updateExtra(k, (e.target as HTMLInputElement).value, extra[k])}
					class="border"
				/>
				<input
					value={extra[k]}
					oninput={(e) => updateExtra(k, k, (e.target as HTMLInputElement).value)}
					class="border"
				/>
				<button type="button" onclick={() => removeExtra(k)}>remove</button>
			</div>
		{/each}
	</div>
</form>
