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
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import ArrowLeftRightIcon from '@lucide/svelte/icons/arrow-left-right';
	import XIcon from '@lucide/svelte/icons/x';
	import {
		Sheet,
		SheetContent,
		SheetFooter,
		SheetHeader,
		SheetTitle
	} from '#lib/components/ui/sheet/index.js';
	import ReferenceDrawer from '#lib/components/editor/reference-drawer.svelte';

	let { data }: PageProps = $props();
	let references = $state<ReferenceSummary[]>(data.references);
	let totalCount = $state(data.count);
	let page = $state(1);
	let pageSize = $state(data.pageSize ?? 50);
	// Switching libraries via the header switcher re-runs the load on the
	// same route; resync server state instead of keeping the previous
	// library's rows. $effect, not $derived: refresh() mutates these.
	$effect(() => {
		const id = data.libraryId;
		references = data.references;
		totalCount = data.count;
		tags = data.tags;
		collections = data.collections;
		page = 1;
		void id;
	});
	let actionError = $state<string | null>(null);
	let actionErrorCode = $state<string | null>(null);
	let tags = $state<TagSummary[]>(data.tags);
	let collections = $state<CollectionSummary[]>(data.collections);
	let search = $state('');
	let extPresent = $state(false);
	// Per-browser only: localStorage is this browser's storage, never sent
	// to the server or tied to the account.
	let extDismissed = $state(false);
	onMount(() => {
		try {
			extDismissed = localStorage.getItem('pergamum:ext-card-dismissed') === '1';
		} catch {
			// Storage unavailable (private mode etc.): show the card.
		}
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
	let importDrawerOpen = $state(false);
	let drawerOpen = $state(false);
	let editingRef = $state<ReferenceSummary | null>(null);

	async function openEditor(id: string) {
		try {
			editingRef = await api.getReference(id, data.libraryId);
			drawerOpen = true;
		} catch (err) {
			showError(err);
		}
	}

	const subtle = 'text-sm text-muted-foreground underline-offset-2 hover:underline';

	// Viewers get a read-only library: no create/edit/delete controls.
	const readOnly = $derived(data.role === 'viewer');

	const totalPages = $derived(Math.max(1, Math.ceil(totalCount / pageSize)));
	const pageStart = $derived(totalCount === 0 ? 0 : (page - 1) * pageSize + 1);
	const pageEnd = $derived(Math.min(page * pageSize, totalCount));

	// Windowed page numbers: all pages when few, else first/last + neighbours.
	const pageNumbers = $derived.by(() => {
		if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
		const pages = new Set([1, 2, totalPages - 1, totalPages, page - 1, page, page + 1]);
		const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
		const out: Array<number | '…'> = [];
		let prev = 0;
		for (const p of sorted) {
			if (p - prev > 1) out.push('…');
			out.push(p);
			prev = p;
		}
		return out;
	});

	function showError(err: unknown) {
		actionError = err instanceof Error ? err.message : 'Something went wrong.';
		actionErrorCode = err instanceof api.ApiError ? `HTTP ${err.status}` : null;
	}

	async function refresh() {
		try {
			const res = await api.listReferences({
				search: search || undefined,
				tagIds: selectedTags.length ? selectedTags : undefined,
				collectionId: selectedCollection ?? undefined,
				limit: pageSize,
				offset: (page - 1) * pageSize
			});
			actionError = null;
			actionErrorCode = null;
			// Deleted the last row(s) on a later page: step back instead of
			// showing an empty page while earlier pages still have items.
			if (res.references.length === 0 && res.count > 0 && page > 1) {
				page = Math.ceil(res.count / pageSize);
				return refresh();
			}
			references = res.references;
			totalCount = res.count;
		} catch (err) {
			showError(err);
		}
	}

	async function refreshFromFirstPage() {
		page = 1;
		await refresh();
	}

	async function deleteReferenceRow(r: ReferenceSummary) {
		if (!confirm(`Delete “${r.title ?? r.citationKey}”? This cannot be undone.`)) return;
		try {
			await api.deleteReference(r.id);
			await refresh();
		} catch (err) {
			showError(err);
		}
	}

	function onSearchInput() {
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			void refreshFromFirstPage();
		}, 300);
	}

	function toggleTag(id: string) {
		if (selectedTags.includes(id)) selectedTags = selectedTags.filter((t) => t !== id);
		else selectedTags = [...selectedTags, id];
		void refreshFromFirstPage();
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
		await refreshFromFirstPage();
	}

	function dismissExtCard() {
		extDismissed = true;
		try {
			localStorage.setItem('pergamum:ext-card-dismissed', '1');
		} catch {
			// Storage unavailable: dismissal lasts for this page load only.
		}
	}

	async function doImport() {
		try {
			importReport = await api.importText(importFormat, importText);
			await refreshFromFirstPage();
		} catch (err) {
			showError(err);
		}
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
							void refreshFromFirstPage();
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
		<!-- Native color picker: no shadcn-svelte/bits-ui color-picker
		     exists. Untouched keeps tagColor '' -> no color is stored. -->
		<input
			data-testid="tag-color"
			type="color"
			value={tagColor || '#000000'}
			oninput={(e: Event) => (tagColor = (e.currentTarget as HTMLInputElement).value)}
			aria-label="Tag color"
			class="mb-2 h-9 w-full cursor-pointer rounded-md border border-input bg-background"
		/>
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
		<div class="mb-4 flex gap-2">
			<Input
				data-testid="search-input"
				bind:value={search}
				oninput={onSearchInput}
				placeholder="Search..."
				class="flex-1"
			/>
			{#if !readOnly}
				<Button
					variant="outline"
					data-testid="import-export-open"
					onclick={() => (importDrawerOpen = true)}
				>
					<ArrowLeftRightIcon />
					Import / Export
				</Button>
			{/if}
		</div>

		{#if actionError}
			<div
				data-testid="library-error"
				role="alert"
				class="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
			>
				<p>{actionError}</p>
				{#if actionErrorCode}<p data-testid="library-error-code" class="font-mono text-xs">
						{actionErrorCode}
					</p>{/if}
			</div>
		{/if}

		{#if !extPresent && !extDismissed}
			<div class="relative mb-4">
				<Button
					variant="ghost"
					size="icon-sm"
					data-testid="ext-dismiss"
					aria-label="Dismiss browser extension card"
					class="absolute top-2 right-2 z-10"
					onclick={dismissExtCard}
				>
					<XIcon />
				</Button>
				<Card>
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
									Chrome / Edge: open edge://extensions (chrome://extensions), enable Developer
									mode, "Load unpacked" and pick the unzipped folder.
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
			</div>
		{/if}

		{#if !readOnly}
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
		{/if}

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
						<TableHead class="w-[5rem]">Actions</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{#each references as r (r.id)}
						<TableRow data-testid="reference-row" data-id={r.id}>
							<TableCell>
								<!-- Citation key opens the same edit drawer as the
								     pencil button; the full page is reachable from
								     inside the drawer ("Open as page"). -->
								<button
									type="button"
									data-testid="row-open"
									aria-label={`Open ${r.citationKey}`}
									class="block truncate text-left font-mono text-xs hover:underline"
									onclick={() => openEditor(r.id)}
								>
									{r.citationKey}
								</button>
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
							<TableCell>
								<div class="flex gap-1">
									<!-- Icon buttons only; the citation-key button above
									     opens the same drawer. -->
									{#if !readOnly}
										<Button
											variant="ghost"
											size="icon-sm"
											data-testid="row-edit"
											aria-label={`Edit ${r.title ?? r.citationKey}`}
											onclick={() => openEditor(r.id)}
										>
											<PencilIcon />
										</Button>
										<Button
											variant="ghost"
											size="icon-sm"
											data-testid="row-delete"
											aria-label={`Delete ${r.title ?? r.citationKey}`}
											onclick={() => deleteReferenceRow(r)}
										>
											<Trash2Icon />
										</Button>
									{/if}
								</div>
							</TableCell>
						</TableRow>
					{:else}
						<TableRow>
							<TableCell colspan={7} class="py-6 text-center text-muted-foreground">
								No references yet — capture a DOI above or import a bibliography.
							</TableCell>
						</TableRow>
					{/each}
				</TableBody>
			</Table>
		</div>

		{#if totalCount > 0}
			<div data-testid="pagination" class="mt-4 flex flex-wrap items-center justify-between gap-3">
				<p data-testid="pagination-info" class="text-sm text-muted-foreground">
					Showing {pageStart}–{pageEnd} of {totalCount}
				</p>
				<div class="flex items-center gap-2">
					<Select
						type="single"
						value={String(pageSize)}
						onValueChange={(v: string) => {
							pageSize = Number(v);
							void refreshFromFirstPage();
						}}
					>
						<SelectTrigger data-testid="page-size" class="w-24">
							<SelectValue placeholder="Per page" />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="25">25 / page</SelectItem>
							<SelectItem value="50">50 / page</SelectItem>
							<SelectItem value="100">100 / page</SelectItem>
						</SelectContent>
					</Select>
					<Button
						variant="outline"
						size="sm"
						data-testid="pagination-prev"
						disabled={page <= 1}
						onclick={() => {
							if (page > 1) {
								page--;
								void refresh();
							}
						}}
					>
						Previous
					</Button>
					{#each pageNumbers as p (String(p))}
						{#if p === '…'}
							<span aria-hidden="true" class="px-1 text-muted-foreground">…</span>
						{:else}
							<Button
								variant={p === page ? 'default' : 'outline'}
								size="sm"
								data-testid="pagination-page-{p}"
								aria-current={p === page ? 'page' : undefined}
								disabled={p === page}
								onclick={() => {
									page = p;
									void refresh();
								}}
							>
								{p}
							</Button>
						{/if}
					{/each}
					<Button
						variant="outline"
						size="sm"
						data-testid="pagination-next"
						disabled={page >= totalPages}
						onclick={() => {
							if (page < totalPages) {
								page++;
								void refresh();
							}
						}}
					>
						Next
					</Button>
				</div>
			</div>
		{/if}

		<Sheet bind:open={importDrawerOpen}>
			<SheetContent data-testid="import-export-drawer" class="gap-0 p-0">
				<SheetHeader class="px-6 pt-6 pb-4">
					<SheetTitle>Import / Export</SheetTitle>
				</SheetHeader>
				<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
					<div class="flex flex-wrap items-center gap-2">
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
						class="resize-y"
					/>
					{#if importReport}
						<div data-testid="import-report" class="text-sm text-muted-foreground">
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
				<SheetFooter class="border-t bg-popover px-6 py-4">
					<Button
						variant="outline"
						data-testid="import-export-close"
						onclick={() => (importDrawerOpen = false)}
					>
						Close
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>

		{#if editingRef}
			{#key editingRef.id}
				<ReferenceDrawer
					bind:open={drawerOpen}
					reference={editingRef}
					{tags}
					{collections}
					role={data.role}
					libraryId={data.libraryId}
					onMutated={refresh}
				/>
			{/key}
		{/if}
	</main>
</div>
