<script lang="ts">
	/**
	 * Annotated PDF viewer (phase 1). Renders every page with pdf.js
	 * (canvas + text layer), overlays server-side annotations, and
	 * autosaves every create/edit/delete immediately — the PDF bytes
	 * themselves are never modified.
	 *
	 * Highlight: select text on a page. Note: enable "Add note", then
	 * click where the note should sit. Click a highlight/marker to
	 * edit it in the side panel.
	 */
	import type { PDFDocumentProxy } from 'pdfjs-dist';
	import * as pdfjsLib from 'pdfjs-dist';
	import { TextLayer } from 'pdfjs-dist';
	import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
	import {
		listAnnotations,
		createAnnotation,
		updateAnnotation,
		deleteAnnotation,
		type AnnotationSummary
	} from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';

	pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

	let {
		attachmentId,
		url,
		readOnly = false
	}: { attachmentId: string; url: string; readOnly?: boolean } = $props();

	const SCALE = 1.5;
	const COLORS = ['#facc15', '#f9a8d4', '#93c5fd', '#86efac', '#fca5a5'];

	let doc = $state<PDFDocumentProxy | null>(null);
	let totalPages = $state(0);
	let currentPage = $state(1);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let annotations = $state<AnnotationSummary[]>([]);
	let selectedId = $state<string | null>(null);
	let noteMode = $state(false);
	let saveError = $state<string | null>(null);
	let pagesRoot: HTMLDivElement | null = $state(null);

	async function loadAnnotations() {
		try {
			annotations = await listAnnotations(attachmentId);
		} catch {
			annotations = [];
		}
	}

	async function renderPage(pageNum: number) {
		if (!doc) return;
		const page = await doc.getPage(pageNum);
		const viewport = page.getViewport({ scale: SCALE });
		const wrap = document.createElement('div');
		wrap.className = 'pdf-page relative mb-6 overflow-hidden bg-white shadow';
		wrap.dataset.page = String(pageNum);
		wrap.id = `pdf-page-${pageNum}`;
		wrap.style.width = `${viewport.width}px`;
		wrap.style.height = `${viewport.height}px`;
		const canvas = document.createElement('canvas');
		canvas.width = viewport.width;
		canvas.height = viewport.height;
		wrap.append(canvas);
		const textDiv = document.createElement('div');
		textDiv.className = 'textLayer';
		wrap.append(textDiv);
		// Highlight overlay (rendered after annotations load; see refreshOverlays).
		const overlay = document.createElement('div');
		overlay.className = 'annotation-overlay absolute inset-0';
		overlay.dataset.overlay = String(pageNum);
		wrap.append(overlay);
		// pdf.js renders imperatively into this container; Svelte owns only
		// the container element itself.
		// eslint-disable-next-line svelte/no-dom-manipulating
		pagesRoot?.append(wrap);
		await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
		const textLayer = new TextLayer({
			textContentSource: await page.getTextContent(),
			container: textDiv,
			viewport
		});
		await textLayer.render();
	}

	$effect(() => {
		const task = pdfjsLib.getDocument({ url });
		task.promise
			.then(async (loaded) => {
				doc = loaded;
				totalPages = loaded.numPages;
				for (let p = 1; p <= totalPages; p++) await renderPage(p);
				await loadAnnotations();
				refreshOverlays();
				loading = false;
			})
			.catch((err: unknown) => {
				loadError = err instanceof Error ? err.message : 'Failed to load PDF.';
				loading = false;
			});
		return () => {
			void task.destroy();
		};
	});

	function refreshOverlays() {
		if (!pagesRoot) return;
		for (const overlay of pagesRoot.querySelectorAll<HTMLElement>('[data-overlay]')) {
			const page = Number(overlay.dataset.overlay);
			overlay.replaceChildren();
			for (const a of annotations.filter((x) => x.page === page)) {
				for (const r of a.rects) {
					const el = document.createElement('div');
					el.dataset.testid = a.type === 'highlight' ? 'annotation-highlight' : 'annotation-note';
					el.dataset.id = a.id;
					el.style.position = 'absolute';
					el.style.left = `${r.x * 100}%`;
					el.style.top = `${r.y * 100}%`;
					el.style.width = `${Math.max(r.w * 100, a.type === 'note' ? 2 : 0.1)}%`;
					el.style.height = `${Math.max(r.h * 100, a.type === 'note' ? 2 : 0.1)}%`;
					if (a.type === 'highlight') {
						el.style.backgroundColor = a.color;
						el.style.opacity = '0.45';
					} else {
						el.style.backgroundColor = a.color;
						el.style.borderRadius = '9999px';
						el.style.minWidth = '14px';
						el.style.minHeight = '14px';
						el.style.boxShadow = '0 0 0 2px white';
					}
					el.style.cursor = 'pointer';
					el.addEventListener('click', (e) => {
						e.stopPropagation();
						selectAnnotation(a.id);
					});
					overlay.append(el);
				}
			}
		}
	}

	function selectAnnotation(id: string) {
		selectedId = id;
		const a = annotations.find((x) => x.id === id);
		if (a) scrollToPage(a.page);
	}

	function scrollToPage(page: number) {
		currentPage = page;
		document.getElementById(`pdf-page-${page}`)?.scrollIntoView({ block: 'start' });
	}

	function pageWrapFromEvent(event: Event): HTMLElement | null {
		const el = (event.target as HTMLElement).closest<HTMLElement>('.pdf-page');
		return el;
	}

	async function onMouseUp(event: MouseEvent) {
		if (readOnly) return;
		if (noteMode) return;
		if (
			(event.target as HTMLElement).closest(
				'[data-testid="annotation-highlight"],[data-testid="annotation-note"]'
			)
		)
			return;
		const wrap = pageWrapFromEvent(event);
		if (!wrap) return;
		const selection = window.getSelection();
		if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
		const excerpt = selection.toString().trim();
		if (!excerpt) return;
		const pageRect = wrap.getBoundingClientRect();
		const range = selection.getRangeAt(0);
		const rects = [...range.getClientRects()]
			.filter((r) => r.width > 0 && r.height > 0)
			.map((r) => ({
				x: Math.max(0, Math.min(1, (r.left - pageRect.left) / pageRect.width)),
				y: Math.max(0, Math.min(1, (r.top - pageRect.top) / pageRect.height)),
				w: Math.max(0, Math.min(1, r.width / pageRect.width)),
				h: Math.max(0, Math.min(1, r.height / pageRect.height))
			}));
		if (rects.length === 0) return;
		selection.removeAllRanges();
		try {
			const created = await createAnnotation(attachmentId, {
				page: Number(wrap.dataset.page),
				type: 'highlight',
				rects,
				excerpt,
				comment: '',
				color: '#facc15'
			});
			annotations = [...annotations, created];
			refreshOverlays();
			selectAnnotation(created.id);
		} catch {
			saveError = 'Could not save highlight.';
		}
	}

	async function onPageClick(event: MouseEvent) {
		if (readOnly) return;
		if (!noteMode) return;
		const wrap = pageWrapFromEvent(event);
		if (!wrap) return;
		const pageRect = wrap.getBoundingClientRect();
		const x = Math.max(0, Math.min(1, (event.clientX - pageRect.left) / pageRect.width));
		const y = Math.max(0, Math.min(1, (event.clientY - pageRect.top) / pageRect.height));
		try {
			const created = await createAnnotation(attachmentId, {
				page: Number(wrap.dataset.page),
				type: 'note',
				rects: [{ x, y, w: 0.02, h: 0.02 }],
				excerpt: '',
				comment: '',
				color: '#facc15'
			});
			annotations = [...annotations, created];
			refreshOverlays();
			selectAnnotation(created.id);
		} catch {
			saveError = 'Could not save note.';
		}
	}

	async function savePatch(a: AnnotationSummary, patch: Partial<AnnotationSummary>) {
		try {
			const updated = await updateAnnotation(attachmentId, a.id, patch);
			annotations = annotations.map((x) => (x.id === a.id ? updated : x));
			refreshOverlays();
		} catch {
			saveError = 'Could not save annotation.';
		}
	}

	async function removeAnnotation(a: AnnotationSummary) {
		try {
			await deleteAnnotation(attachmentId, a.id);
			annotations = annotations.filter((x) => x.id !== a.id);
			if (selectedId === a.id) selectedId = null;
			refreshOverlays();
		} catch {
			saveError = 'Could not delete annotation.';
		}
	}
</script>

<div data-testid="annotated-viewer" class="flex h-[calc(100vh-6rem)] min-h-0">
	<div class="flex min-w-0 flex-1 flex-col">
		<div class="flex flex-wrap items-center gap-2 border-b px-4 py-2">
			<Button
				variant="outline"
				size="sm"
				disabled={currentPage <= 1}
				onclick={() => scrollToPage(currentPage - 1)}
			>
				←
			</Button>
			<span data-testid="annotation-page-indicator" class="text-sm tabular-nums">
				{currentPage} / {totalPages || '…'}
			</span>
			<Button
				variant="outline"
				size="sm"
				disabled={currentPage >= totalPages}
				onclick={() => scrollToPage(currentPage + 1)}
			>
				→
			</Button>
			<Button
				variant={noteMode ? 'default' : 'outline'}
				size="sm"
				data-testid="annotation-note-mode"
				aria-pressed={noteMode}
				disabled={readOnly}
				onclick={() => (noteMode = !noteMode)}
			>
				{noteMode ? 'Click a page to place note…' : 'Add note'}
			</Button>
			<span class="text-sm text-muted-foreground">Select text to highlight.</span>
		</div>

		{#if loading}
			<p class="p-4 text-sm text-muted-foreground">Loading PDF…</p>
		{:else if loadError}
			<p data-testid="annotation-load-error" class="p-4 text-sm text-destructive">{loadError}</p>
		{/if}
		<div
			bind:this={pagesRoot}
			data-testid="annotation-pages"
			class="min-h-0 flex-1 overflow-auto bg-muted/40 p-6"
			onmouseup={onMouseUp}
			onclick={onPageClick}
		></div>
	</div>

	<aside class="flex w-80 shrink-0 flex-col border-l">
		<div class="border-b px-4 py-3">
			<h2 class="font-medium">Annotations</h2>
			{#if saveError}<p data-testid="annotation-save-error" class="text-sm text-destructive">
					{saveError}
				</p>{/if}
		</div>
		<div data-testid="annotation-list" class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
			{#if annotations.length === 0}
				<p class="text-sm text-muted-foreground">No annotations yet.</p>
			{/if}
			{#each annotations as a (a.id)}
				<div
					data-testid="annotation-item"
					data-id={a.id}
					class="rounded-md border p-3 {selectedId === a.id ? 'border-primary' : ''}"
				>
					<button
						data-testid="annotation-goto"
						class="text-left text-sm font-medium"
						onclick={() => selectAnnotation(a.id)}
					>
						{a.type === 'highlight' ? 'Highlight' : 'Note'} · page {a.page}
					</button>
					{#if a.excerpt}
						<p class="mt-1 line-clamp-3 text-sm text-muted-foreground">“{a.excerpt}”</p>
					{/if}
					<Textarea
						data-testid="annotation-comment"
						value={a.comment}
						onchange={(e: Event) =>
							savePatch(a, { comment: (e.currentTarget as HTMLTextAreaElement).value })}
						placeholder="Add a comment…"
						rows={2}
						class="mt-2 resize-y"
					/>
					<div class="mt-2 flex items-center gap-2">
						<Input
							data-testid="annotation-color"
							type="color"
							value={a.color}
							onchange={(e: Event) =>
								savePatch(a, { color: (e.currentTarget as HTMLInputElement).value })}
							class="h-8 w-12 cursor-pointer p-1"
							aria-label="Annotation color"
						/>
						{#each COLORS as c (c)}
							<button
								data-testid="annotation-color-preset"
								data-color={c}
								aria-label={`Color ${c}`}
								class="h-6 w-6 rounded-full border {a.color === c ? 'ring-2 ring-primary' : ''}"
								style="background-color: {c}"
								onclick={() => savePatch(a, { color: c })}
							></button>
						{/each}
						<Button
							variant="ghost"
							size="sm"
							data-testid="annotation-delete"
							onclick={() => removeAnnotation(a)}
						>
							Delete
						</Button>
					</div>
				</div>
			{/each}
		</div>
	</aside>
</div>
