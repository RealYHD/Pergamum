<script lang="ts">
	import { attachmentDownloadUrl } from '#lib/api.js';
	import PdfViewer from '#lib/components/pdf/pdf-viewer.svelte';

	let { data }: { data: { attachment: { id: string; filename: string; mimeType: string } } } =
		$props();
</script>

<header>
	<h1>{data.attachment.filename}</h1>
</header>

{#if data.attachment.mimeType === 'application/pdf'}
	<PdfViewer url={attachmentDownloadUrl(data.attachment.id)} />
{:else}
	<a href={attachmentDownloadUrl(data.attachment.id)}>Download</a>
{/if}
