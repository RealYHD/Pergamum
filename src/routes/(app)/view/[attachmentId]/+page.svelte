<script lang="ts">
	import { attachmentInlineUrl } from '#lib/api.js';
	import AnnotatedViewer from '#lib/components/pdf/annotated-viewer.svelte';

	let {
		data
	}: { data: { role: string; attachment: { id: string; filename: string; mimeType: string } } } =
		$props();
</script>

<header>
	<h1>{data.attachment.filename}</h1>
</header>

{#if data.attachment.mimeType === 'application/pdf'}
	<AnnotatedViewer
		attachmentId={data.attachment.id}
		url={attachmentInlineUrl(data.attachment.id)}
		readOnly={data.role === 'viewer'}
	/>
{:else}
	<a href={attachmentInlineUrl(data.attachment.id)}>Download</a>
{/if}
