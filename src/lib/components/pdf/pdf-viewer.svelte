<script lang="ts">
	import type { PDFDocumentProxy } from 'pdfjs-dist';
	import * as pdfjsLib from 'pdfjs-dist';
	import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

	pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

	let { url }: { url: string } = $props();
	let canvas = $state<HTMLCanvasElement | null>(null);
	let pageNum = $state(1);
	let totalPages = $state(0);
	let doc: PDFDocumentProxy | null = null;

	async function load() {
		doc = await pdfjsLib.getDocument({ url }).promise;
		totalPages = doc.numPages;
		await render();
	}

	async function render() {
		if (!doc || !canvas) return;
		const page = await doc.getPage(pageNum);
		const vp = page.getViewport({ scale: 1.5 });
		canvas.width = vp.width;
		canvas.height = vp.height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
	}

	$effect(() => {
		void load();
	});
</script>

<canvas data-testid="pdf-canvas" bind:this={canvas}></canvas>
<div class="mt-2 gap-2 flex items-center">
	<button
		data-testid="pdf-prev"
		onclick={() => {
			if (pageNum > 1) {
				pageNum--;
				void render();
			}
		}}
	>
		Prev
	</button>
	<button
		data-testid="pdf-next"
		onclick={() => {
			if (pageNum < totalPages) {
				pageNum++;
				void render();
			}
		}}
	>
		Next
	</button>
	<span class="text-sm text-muted-foreground">{pageNum} / {totalPages}</span>
</div>
