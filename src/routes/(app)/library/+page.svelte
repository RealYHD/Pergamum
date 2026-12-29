<script lang="ts">
	import type { PageProps } from './$types';
	import type { ReferenceInput } from '#lib/server/services/references.js';
	import type { CollectionSummary, ImportReport, ReferenceSummary, TagSummary } from '#lib/api.js';
	import * as api from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Card, CardContent, CardHeader, CardTitle } from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/components/ui/select/index.js';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '#lib/components/ui/table/index.js';
	import { onMount } from 'svelte';

	let { data }: PageProps = $props();
	let references = $state<ReferenceSummary[]>(data.references);
	let tags = $state<TagSummary[]>(data.tags);
	let collections = $state<CollectionSummary[]>(data.collections);
	let search = $state('');
	let extPresent = $state(false);
	onMount(() => {
		if (document.documentElement.dataset.pergamumExtension === '1') {
			extPresent = true;
			return;
		}
		const onReady = () => (extPresent = true);
		window.addEventListener('pergamum-extension-ready', onReady);
		return () => window.removeEventListener('pergamum-extension-ready', onReady);
	});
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
		<Input
			data-testid="collection-create-input"
			bind:value={collectionName}
			placeholder="New collection"
			class="mb-2"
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
		<Input data-testid="tag-create-input" bind:value={tagName} placeholder="New tag" class="mb-2" />
		<Input bind:value={tagColor} placeholder="color" class="mb-2" />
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
		<Input
			data-testid="search-input"
			bind:value={search}
			oninput={onSearchInput}
			placeholder="Search..."
			class="mb-4"
		/>

		{#if !extPresent}
			<Card class="mb-4">
				<CardHeader>
					<CardTitle class="text-base">Browser extension</CardTitle>
				</CardHeader>
				<CardContent>
					<p class="mb-2 text-sm text-muted-foreground">
						Capture DOIs, arXiv ids and ISBNs straight from paper pages. The extension was not
						detected in this browser.
					</p>
					<div class="mb-2 flex flex-wrap gap-2">
						<Button
							data-testid="ext-download-chrome"
							variant="outline"
							size="sm"
							onclick={() => (location.href = '/api/extension/download/chrome')}
						>
							Download for Chrome / Edge
						</Button>
						<Button
							data-testid="ext-download-firefox"
							variant="outline"
							size="sm"
							onclick={() => (location.href = '/api/extension/download/firefox')}
						>
							Download for Firefox
						</Button>
					</div>
					<details class="text-sm">
						<summary class="cursor-pointer text-muted-foreground">Install instructions</summary>
						<ol class="mt-2 list-decimal space-y-1 pl-4 text-muted-foreground">
							<li>Unzip the download.</li>
							<li>
								Chrome / Edge: open edge://extensions (chrome://extensions), enable Developer mode,
								"Load unpacked" and pick the unzipped folder.
							</li>
							<li>
								Firefox: open about:debugging#/runtime/this-firefox, "Load Temporary Add-on" and
								pick the unzipped manifest.json (temporary until restart).
							</li>
							<li>Open the Pergamum popup, enter this site's URL and Connect.</li>
						</ol>
					</details>
				</CardContent>
			</Card>
		{/if}

		<Card class="mb-4">
			<CardHeader>
				<CardTitle class="text-base">DOI Capture</CardTitle>
			</CardHeader>
			<CardContent>
				<div class="flex gap-2">
					<Input
						data-testid="capture-input"
						bind:value={captureId}
						placeholder="DOI, arXiv id, ISBN or doi.org URL"
						class="flex-1"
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
						<Input
							data-testid="capture-key"
							bind:value={captureKey}
							placeholder="citation key"
							class="flex-1"
						/>
						<Button size="sm" data-testid="capture-save" onclick={saveCapture}>Save</Button>
					</div>
				{/if}
			</CardContent>
		</Card>

		<div class="overflow-x-auto">
			<Table class="w-full min-w-[46rem] table-fixed">
				<TableHeader>
					<TableRow>
						<TableHead class="w-[8rem]">Key</TableHead>
						<TableHead>Title</TableHead>
						<TableHead class="w-[10rem]">Authors</TableHead>
						<TableHead class="w-[3.5rem]">Year</TableHead>
						<TableHead class="w-[9rem]">Journal</TableHead>
						<TableHead class="w-[8rem]">Tags</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each references as r (r.id)}
						<TableRow data-testid="reference-row" data-id={r.id}>
							<TableCell>
								<a
									href={`/references/${r.id}`}
									class="block truncate font-mono text-xs hover:underline"
								>
									{r.citationKey}
								</a>
							</TableCell>
							<TableCell>
								<div class="truncate" title={r.title ?? ''}>{r.title}</div>
							</TableCell>
							<TableCell>
								<div class="truncate">{(r.authors ?? []).join(', ')}</div>
							</TableCell>
							<TableCell>{r.year ?? ''}</TableCell>
							<TableCell>
								<div class="truncate">{r.journal ?? ''}</div>
							</TableCell>
							<TableCell>
								{#each r.tags ?? [] as t (t.id)}
									<span class="mr-1 rounded border px-1 text-xs">{t.name}</span>
								{/each}
							</TableCell>
						</TableRow>
					{:else}
						<TableRow>
							<TableCell colspan={6} class="py-6 text-center text-muted-foreground">
								No references yet — capture a DOI above or import a bibliography.
							</TableCell>
						</TableRow>
					{/each}
				</TableBody>
			</Table>
		</div>

		<Card class="mt-4">
			<CardHeader>
				<CardTitle class="text-base">Import/Export</CardTitle>
			</CardHeader>
			<CardContent>
				<div class="mb-2 flex flex-wrap items-center gap-2">
					<Select
						type="single"
						value={importFormat}
						onValueChange={(v: string) => (importFormat = v as 'bibtex' | 'ris')}
					>
						<SelectTrigger data-testid="import-format" class="w-28">
							<SelectValue placeholder="Format" />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="bibtex">bibtex</SelectItem>
							<SelectItem value="ris">ris</SelectItem>
						</SelectContent>
					</Select>
					<input data-testid="import-file" type="file" onchange={onFile} class="text-sm" />
					<Button size="sm" data-testid="import-submit" onclick={doImport}>Import</Button>
				</div>
				<Textarea
					data-testid="import-textarea"
					bind:value={importText}
					rows={4}
					placeholder="…or paste BibTeX/RIS here"
					class="mb-2 resize-y"
				/>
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
			</CardContent>
		</Card>
	</main>
</div>
