<script lang="ts">
	import { attachmentInlineUrl } from '#lib/api.js';

	let { data }: { data: { attachment: { id: string; filename: string; mimeType: string } } } =
		$props();
</script>

<header>
	<h1>{data.attachment.filename}</h1>
</header>

{#if data.attachment.mimeType === 'application/pdf'}
	<!-- Native browser PDF viewer via inline serving — no pdf.js overlay. -->
	<iframe
		data-testid="pdf-frame"
		title={data.attachment.filename}
		src={attachmentInlineUrl(data.attachment.id)}
		class="h-[calc(100vh-6rem)] w-full border-0"
	></iframe>
{:else}
	<a href={attachmentInlineUrl(data.attachment.id)}>Download</a>
{/if}
