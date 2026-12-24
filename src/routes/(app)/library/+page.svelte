<script lang="ts">
	import type { PageProps } from './$types';
	import type { ReferenceInput } from '#lib/server/services/references.js';
	import type { CollectionSummary, ImportReport, ReferenceSummary, TagSummary } from '#lib/api.js';
	import * as api from '#lib/api.js';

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

<div class="gap-4 p-4 flex">
	<aside class="w-64">
		<h2 class="mb-2 font-bold">Collections</h2>
		<input
			data-testid="collection-create-input"
			bind:value={collectionName}
			class="mb-2 px-2 py-1 w-full border"
		/>
		<button
			data-testid="collection-create-submit"
			onclick={createCollection}
			class="mb-4 px-2 py-1 border"
		>
			Add
		</button>
		<ul>
			{#each collections as c (c.id)}
				<li>
					<button
						data-testid="collection-node"
						onclick={() => {
							selectedCollection = c.id;
							void refresh();
						}}
						class="w-full text-left"
						style="padding-left: {collectionDepth(c) * 12}px"
					>
						{c.name}
					</button>
					<button onclick={() => deleteCollection(c.id)}>×</button>
				</li>
			{/each}
		</ul>

		<h2 class="mb-2 mt-4 font-bold">Tags</h2>
		<input
			data-testid="tag-create-input"
			bind:value={tagName}
			class="mb-2 px-2 py-1 w-full border"
		/>
		<input bind:value={tagColor} placeholder="color" class="mb-2 px-2 py-1 w-full border" />
		<button data-testid="tag-create-submit" onclick={createTag} class="mb-4 px-2 py-1 border">
			Add
		</button>
		<div data-testid="tag-filter" class="gap-2 flex flex-wrap">
			{#each tags as t (t.id)}
				<span class="gap-1 flex items-center">
					<button
						data-testid="tag-option"
						onclick={() => toggleTag(t.id)}
						class="px-2 py-1 border"
						class:border-2={selectedTags.includes(t.id)}
					>
						{t.name}
					</button>
					<button onclick={() => deleteTag(t.id)}>×</button>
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
			class="mb-4 px-2 py-1 w-full border"
		/>

		<div class="mb-4 p-4 border">
			<h2 class="font-bold">DOI Capture</h2>
			<input
				data-testid="capture-input"
				bind:value={captureId}
				placeholder="DOI, arXiv id, ISBN or doi.org URL"
				class="mb-2 px-2 py-1 w-full border"
			/>
			<button data-testid="capture-submit" onclick={capture} class="mb-2 px-2 py-1 border">
				Lookup
			</button>
			{#if preview}
				<div data-testid="capture-preview">
					<p>{preview.title} - {preview.year} - {preview.journal}</p>
					<p>{(preview.authors ?? []).join(', ')}</p>
					<p>{preview.doi}</p>
				</div>
				<input
					data-testid="capture-key"
					bind:value={captureKey}
					class="mb-2 px-2 py-1 w-full border"
				/>
				<button data-testid="capture-save" onclick={saveCapture} class="px-2 py-1 border">
					Save
				</button>
			{/if}
		</div>

		<table class="w-full border">
			<tbody>
				{#each references as r (r.id)}
					<tr data-testid="reference-row" data-id={r.id}>
						<td><a href={`/references/${r.id}`}>{r.citationKey}</a></td>
						<td>{r.title}</td>
						<td>{(r.authors ?? []).join(', ')}</td>
						<td>{r.year ?? ''}</td>
						<td>{r.journal ?? ''}</td>
						<td>
							{#each r.tags ?? [] as t (t.id)}
								<span class="mr-1 rounded px-1 border">{t.name}</span>
							{/each}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<div class="mt-4 p-4 border">
			<h2 class="font-bold">Import/Export</h2>
			<select data-testid="import-format" bind:value={importFormat} class="mb-2 px-2 py-1 border">
				<option value="bibtex">bibtex</option>
				<option value="ris">ris</option>
			</select>
			<textarea
				data-testid="import-textarea"
				bind:value={importText}
				class="mb-2 px-2 py-1 w-full border"></textarea>
			<input data-testid="import-file" type="file" onchange={onFile} class="mb-2" />
			<button data-testid="import-submit" onclick={doImport} class="mb-2 px-2 py-1 border">
				Import
			</button>
			{#if importReport}
				<div data-testid="import-report">
					imported {importReport.imported}, skipped {importReport.skipped.length}
				</div>
			{/if}
			<div class="mt-2">
				<button
					data-testid="export-bibtex"
					onclick={() => doExport('bibtex')}
					class="mr-2 px-2 py-1 border"
				>
					Export BibTeX
				</button>
				<button data-testid="export-ris" onclick={() => doExport('ris')} class="px-2 py-1 border">
					Export RIS
				</button>
			</div>
		</div>
	</main>
</div>
