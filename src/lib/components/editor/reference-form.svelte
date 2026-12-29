<script lang="ts">
	import type { ReferenceInput, TagSummary } from '#lib/api.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import TagPicker from './tag-picker.svelte';

	// The parent owns the draft: one deep $state object bound in place.
	// Mutating it updates the parent's reactive reference (Svelte 5 idiom),
	// so no onChange callback and no effects are needed here.
	let {
		tags,
		value
	}: {
		tags: TagSummary[];
		value: ReferenceInput;
	} = $props();

	const label = 'grid gap-1.5 text-sm font-medium';
	const subtle = 'text-sm text-muted-foreground underline-offset-2 hover:underline';
</script>

<form class="max-w-4xl space-y-4 p-6">
	<div class="grid gap-3 md:grid-cols-3">
		<label class={label}>
			Citation key
			<Input data-testid="editor-key" bind:value={value.citationKey} />
		</label>
		<label class={label}>
			Type
			<Input data-testid="editor-type" bind:value={value.entryType} />
		</label>
		<label class={label}>
			Title
			<Input data-testid="editor-title" bind:value={value.title} />
		</label>
		<label class="grid gap-1.5 text-sm font-medium md:col-span-3">
			Abstract
			<Textarea
				data-testid="editor-abstract"
				bind:value={value.abstract}
				rows={3}
				class="resize-y"
			/>
		</label>
	</div>

	<div class="grid gap-2">
		<span class="text-sm font-medium">Authors</span>
		<button
			type="button"
			data-testid="author-add"
			onclick={() => (value.authors = [...value.authors!, ''])}
			class={subtle}
		>
			Add author
		</button>
		{#each value.authors!.keys() as i (i)}
			<div data-testid="author-row" class="flex gap-2">
				<Input bind:value={value.authors![i]} class="flex-1" />
				<button
					type="button"
					onclick={() => (value.authors = value.authors!.filter((_, idx) => idx !== i))}
					class={subtle}
				>
					remove
				</button>
			</div>
		{/each}
	</div>

	<div class="grid grid-cols-2 gap-2">
		<Input placeholder="year" type="number" bind:value={value.year} />
		<Input placeholder="date" bind:value={value.date} />
		<Input placeholder="journal" bind:value={value.journal} />
		<Input placeholder="booktitle" bind:value={value.booktitle} />
		<Input placeholder="publisher" bind:value={value.publisher} />
		<Input placeholder="volume" bind:value={value.volume} />
		<Input placeholder="issue" bind:value={value.issue} />
		<Input placeholder="pages" bind:value={value.pages} />
		<Input placeholder="edition" bind:value={value.edition} />
		<Input placeholder="doi" bind:value={value.doi} />
		<Input placeholder="url" bind:value={value.url} />
		<Input placeholder="isbn" bind:value={value.isbn} />
		<Input placeholder="issn" bind:value={value.issn} />
		<Input placeholder="keywords" bind:value={value.keywords} />
		<Input placeholder="language" bind:value={value.language} />
	</div>

	<label class="grid gap-1.5 text-sm font-medium">
		Tags
		<TagPicker {tags} bind:selected={value.tagIds} />
	</label>

	<div class="grid gap-2">
		<span class="text-sm font-medium">Extra</span>
		<button
			type="button"
			data-testid="extra-add"
			onclick={() => (value.extra = { ...value.extra, '': '' })}
			class={subtle}
		>
			Add extra
		</button>
		{#each Object.entries(value.extra!) as [k] (k)}
			<div data-testid="extra-row" class="flex gap-2">
				<Input
					value={k}
					oninput={(e: Event) => {
						const next = (e.currentTarget as HTMLInputElement).value;
						const rest: Record<string, string> = {};
						for (const [key, v] of Object.entries(value.extra!)) if (key !== k) rest[key] = v;
						value.extra = { ...rest, [next]: rest[k] };
					}}
					class="flex-1"
				/>
				<Input bind:value={value.extra![k]} class="flex-1" />
				<button
					type="button"
					onclick={() => {
						const rest: Record<string, string> = {};
						for (const [key, v] of Object.entries(value.extra!)) if (key !== k) rest[key] = v;
						value.extra = rest;
					}}
					class={subtle}
				>
					remove
				</button>
			</div>
		{/each}
	</div>
</form>
