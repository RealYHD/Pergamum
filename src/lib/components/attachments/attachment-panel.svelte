<script lang="ts">
	import {
		listAttachments,
		uploadAttachment,
		deleteAttachment,
		attachmentDownloadUrl,
		attachmentInlineUrl,
		fetchPdf,
		ApiError
	} from '#lib/api.js';
	import type { AttachmentSummary } from '#lib/api.js';

	let { referenceId }: { referenceId: string } = $props();

	let rows = $state<AttachmentSummary[]>([]);
	let fetchingPdf = $state(false);
	let fetchError = $state<string | null>(null);
	let fetchErrorCode = $state<string | null>(null);

	function humanize(bytes: number): string {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	async function refresh(): Promise<void> {
		rows = await listAttachments(referenceId);
	}

	$effect(() => {
		void referenceId;
		void refresh();
	});

	async function onChange(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		await uploadAttachment(referenceId, file);
		input.value = '';
		await refresh();
	}

	async function fetchReferencePdf(): Promise<void> {
		fetchingPdf = true;
		fetchError = null;
		fetchErrorCode = null;
		try {
			await fetchPdf(referenceId);
			await refresh();
		} catch (err) {
			fetchError = err instanceof Error ? err.message : 'PDF fetch failed.';
			fetchErrorCode = err instanceof ApiError ? `HTTP ${err.status}` : null;
		} finally {
			fetchingPdf = false;
		}
	}

	async function remove(id: string): Promise<void> {
		await deleteAttachment(id);
		await refresh();
	}
</script>

<div class="attachment-panel space-y-2">
	<div class="flex gap-3">
		<label>
			<input data-testid="attachment-upload" type="file" class="hidden" onchange={onChange} />
			<span>Upload</span>
		</label>
		<button data-testid="attachment-fetch-pdf" disabled={fetchingPdf} onclick={fetchReferencePdf}>
			{fetchingPdf ? 'Fetching PDF…' : 'Fetch PDF'}
		</button>
	</div>
	{#if fetchError}
		<div
			data-testid="attachment-fetch-error"
			role="alert"
			class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
		>
			<p>{fetchError}</p>
			{#if fetchErrorCode}<p data-testid="attachment-fetch-error-code" class="font-mono text-xs">
					{fetchErrorCode}
				</p>{/if}
		</div>
	{/if}

	{#each rows as row (row.id)}
		<div class="attachment-row" data-testid="attachment-row" data-id={row.id}>
			<span>{row.filename}</span>
			<span>{humanize(row.size)}</span>
			<a
				data-testid="attachment-download"
				data-id={row.id}
				href={attachmentDownloadUrl(row.id)}
				download={row.filename}
			>
				Download
			</a>
			{#if row.mimeType === 'application/pdf'}
				<a data-testid="attachment-view" data-id={row.id} href={attachmentInlineUrl(row.id)}>
					View PDF
				</a>
			{/if}
			<button onclick={() => remove(row.id)}>Delete</button>
		</div>
	{/each}
</div>
