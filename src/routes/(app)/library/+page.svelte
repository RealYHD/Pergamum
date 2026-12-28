<script lang="ts">
	import type { PageProps } from './$types';
	import type { ReferenceInput } from '#lib/server/services/references.js';
	import type { CollectionSummary, ImportReport, ReferenceSummary, TagSummary } from '#lib/api.js';
	import * as api from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { data }: PageProps = $props();
	let references = $state<ReferenceSummary[]>(data.references);
	let tags = $state<TagSummary[]>(data.tags);
	let collections = $state<CollectionSummary[]>(data.collections);
	let search = $state('');
	let selectedTags = $state<string[]>([]);
	let selectedCollection = $state<string | null>(null);
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let collectionName = $state('');
	let tagName = $state('');
	let tagColor = $state('');
	let captureId = $state('');
	let preview = $state<Partial<ReferenceInput> | null>(null);
	let captureKey = $state('');
	let importFormat = $state<'bibtex' | 'ris'>('bibtex');
	let importText = $state('');
	let importReport = $state<ImportReport | null>(null);

	const field =
		'w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
	const subtle = 'text-sm text-muted-foreground underline-offset-2 hover:underline';

	async function refresh() {
		const res = await api.listReferences({
			search: search || undefined,
			tagIds: selectedTags.length ? selectedTags : undefined,
			collectionId: selectedCollection ?? undefined
		});
		references = res.references;
	}

	function onSearchInput() {
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			void refresh();
		}, 300);
	}

	function toggleTag(id: string) {
		if (selectedTags.includes(id)) selectedTags = selectedTags.filter((t) => t !== id);
		else selectedTags = [...selectedTags, id];
		void refresh();
	}

	function collectionDepth(c: CollectionSummary): number {
		let depth = 0;
		let current = c;
		while (current.parentId) {
			const parent = collections.find((x) => x.id === current.parentId);
			if (!parent) break;
			current = parent;
			depth++;
		}
		return depth;
	}

	async function createTag() {
		if (!tagName.trim()) return;
		const t = await api.createTag({ name: tagName.trim(), color: tagColor || undefined });
		tags = [...tags, t];
		tagName = '';
		tagColor = '';
	}

	async function deleteTag(id: string) {
		await api.deleteTag(id);
		tags = tags.filter((t) => t.id !== id);
		await refresh();
	}

	async function createCollection() {
		if (!collectionName.trim()) return;
		const c = await api.createCollection({ name: collectionName.trim() });
		collections = [...collections, c];
		collectionName = '';
	}

	async function deleteCollection(id: string) {
		await api.deleteCollection(id);
		collections = collections.filter((c) => c.id !== id);
		if (selectedCollection === id) selectedCollection = null;
		await refresh();
	}

	async function capture() {
		const identifier = captureId.trim().replace(/^https?:\/\/doi\.org\//i, '');
		const r = await api.lookup(identifier);
		preview = r.draft;
		captureKey = `${(r.draft.doi ?? r.draft.url ?? identifier)
			.toLowerCase()
			.replace(/[^a-z0-9]/g, '')}${r.draft.year ?? ''}`;
	}

	async function saveCapture() {
		if (!preview) return;
		await api.createReference({ citationKey: captureKey, ...preview });
		captureId = '';
		preview = null;
		captureKey = '';
		await refresh();
	}

	async function doImport() {
		importReport = await api.importText(importFormat, importText);
		await refresh();
	}

	async function onFile(e: Event) {
		const f = (e.target as HTMLInputElement).files?.[0];
		if (f) importText = await f.text();
	}

	async function doExport(format: 'bibtex' | 'ris') {
		const text = await api.exportText(format);
		const blob = new Blob([text], { type: 'text/plain' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = format === 'bibtex' ? 'pergamum-export.bib' : 'pergamum-export.ris';
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<div class="flex flex-col gap-4 p-4 md:flex-row">
	<aside class="w-full md:w-64">
		<h2 class="mb-2 font-bold">Collections</h2>
		<input
			data-testid="collection-create-input"
			bind:value={collectionName}
			placeholder="New collection"
			class="{field} mb-2"
		/>
		<Button
			variant="outline"
			size="sm"
			data-testid="collection-create-submit"
			onclick={createCollection}
			class="mb-4"
		>
			Add
		</Button>
		<ul>
			{#each collections as c (c.id)}
				<li class="flex items-center gap-1">
					<button
						data-testid="collection-node"
						onclick={() => {
							selectedCollection = c.id;
							void refresh();
						}}
						class="flex-1 truncate rounded px-1 py-0.5 text-left text-sm hover:bg-muted"
						style="padding-left: {collectionDepth(c) * 12}px"
					>
						{c.name}
					</button>
					<button onclick={() => deleteCollection(c.id)} class={subtle} aria-label="delete">
						×
					</button>
				</li>
			{/each}
		</ul>

		<h2 class="mt-4 mb-2 font-bold">Tags</h2>
		<input
			data-testid="tag-create-input"
			bind:value={tagName}
			placeholder="New tag"
			class="{field} mb-2"
		/>
		<input bind:value={tagColor} placeholder="color" class="{field} mb-2" />
		<Button
			variant="outline"
			size="sm"
			data-testid="tag-create-submit"
			onclick={createTag}
			class="mb-4"
		>
			Add
		</Button>
		<div data-testid="tag-filter" class="flex flex-wrap gap-2">
			{#each tags as t (t.id)}
				<span class="flex items-center gap-1">
					<button
						data-testid="tag-option"
						onclick={() => toggleTag(t.id)}
						class="rounded-md border px-2 py-1 text-sm hover:bg-muted"
						class:border-2={selectedTags.includes(t.id)}
					>
						{t.name}
					</button>
					<button onclick={() => deleteTag(t.id)} class={subtle} aria-label="delete"> × </button>
				</span>
			{/each}
		</div>
	</aside>

	<main class="flex-1">
		<input
			data-testid="search-input"
			bind:value={search}
			oninput={onSearchInput}
			placeholder="Search..."
			class="{field} mb-4"
		/>

		<div class="mb-4 rounded-lg border p-4">
			<h2 class="mb-2 font-bold">DOI Capture</h2>
			<div class="flex gap-2">
				<input
					data-testid="capture-input"
					bind:value={captureId}
					placeholder="DOI, arXiv id, ISBN or doi.org URL"
					class="{field} flex-1"
				/>
				<Button size="sm" data-testid="capture-submit" onclick={capture}>Lookup</Button>
			</div>
			{#if preview}
				<div data-testid="capture-preview" class="mt-2 rounded-md bg-muted p-2 text-sm">
					<p class="font-medium">{preview.title} - {preview.year} - {preview.journal}</p>
					<p>{(preview.authors ?? []).join(', ')}</p>
					<p>{preview.doi}</p>
				</div>
				<div class="mt-2 flex gap-2">
					<input
						data-testid="capture-key"
						bind:value={captureKey}
						placeholder="citation key"
						class="{field} flex-1"
					/>
					<Button size="sm" data-testid="capture-save" onclick={saveCapture}>Save</Button>
				</div>
			{/if}
		</div>

		<div class="overflow-x-auto">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b text-left text-muted-foreground">
						<th class="px-2 py-2 font-medium">Key</th>
						<th class="px-2 py-2 font-medium">Title</th>
						<th class="px-2 py-2 font-medium">Authors</th>
						<th class="px-2 py-2 font-medium">Year</th>
						<th class="px-2 py-2 font-medium">Journal</th>
						<th class="px-2 py-2 font-medium">Tags</th>
					</tr>
				</thead>
				<tbody>
					{#each references as r (r.id)}
						<tr data-testid="reference-row" data-id={r.id} class="border-b hover:bg-muted/40">
							<td class="px-2 py-2 align-top">
								<a href={`/references/${r.id}`} class="font-mono text-xs hover:underline">
									{r.citationKey}
								</a>
							</td>
							<td class="px-2 py-2 align-top">{r.title}</td>
							<td class="px-2 py-2 align-top">{(r.authors ?? []).join(', ')}</td>
							<td class="px-2 py-2 align-top">{r.year ?? ''}</td>
							<td class="px-2 py-2 align-top">{r.journal ?? ''}</td>
							<td class="px-2 py-2 align-top">
								{#each r.tags ?? [] as t (t.id)}
									<span class="mr-1 rounded border px-1 text-xs">{t.name}</span>
								{/each}
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="6" class="px-2 py-6 text-center text-muted-foreground">
								No references yet — capture a DOI above or import a bibliography.
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="mt-4 rounded-lg border p-4">
			<h2 class="mb-2 font-bold">Import/Export</h2>
			<div class="mb-2 flex flex-wrap items-center gap-2">
				<select
					data-testid="import-format"
					bind:value={importFormat}
					class="rounded-md border px-2 py-1 text-sm"
				>
					<option value="bibtex">bibtex</option>
					<option value="ris">ris</option>
				</select>
				<input data-testid="import-file" type="file" onchange={onFile} class="text-sm" />
				<Button size="sm" data-testid="import-submit" onclick={doImport}>Import</Button>
			</div>
			<textarea
				data-testid="import-textarea"
				bind:value={importText}
				rows="4"
				placeholder="…or paste BibTeX/RIS here"
				class="{field} mb-2 resize-y"></textarea>
			{#if importReport}
				<div data-testid="import-report" class="mb-2 text-sm text-muted-foreground">
					imported {importReport.imported}, skipped {importReport.skipped.length}
				</div>
			{/if}
			<div class="flex gap-2">
				<Button
					variant="outline"
					size="sm"
					data-testid="export-bibtex"
					onclick={() => doExport('bibtex')}
				>
					Export BibTeX
				</Button>
				<Button
					variant="outline"
					size="sm"
					data-testid="export-ris"
					onclick={() => doExport('ris')}
				>
					Export RIS
				</Button>
			</div>
		</div>
	</main>
</div>
