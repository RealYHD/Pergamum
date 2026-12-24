<script lang="ts">
	import {
		listAttachments,
		uploadAttachment,
		deleteAttachment,
		attachmentDownloadUrl
	} from '#lib/api.js';
	import type { AttachmentSummary } from '#lib/api.js';

	let { referenceId }: { referenceId: string } = $props();

	let rows = $state<AttachmentSummary[]>([]);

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

	async function remove(id: string): Promise<void> {
		await deleteAttachment(id);
		await refresh();
	}
</script>

<div class="attachment-panel">
	<label>
		<input data-testid="attachment-upload" type="file" class="hidden" onchange={onChange} />
		<span>Upload</span>
	</label>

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
				<a data-testid="attachment-view" data-id={row.id} href={`/view/${row.id}`}> View PDF </a>
			{/if}
			<button onclick={() => remove(row.id)}>Delete</button>
		</div>
	{/each}
</div>
