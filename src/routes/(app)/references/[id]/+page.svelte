<script lang="ts">
	import { goto } from '$app/navigation';
	import type { PageProps } from './$types';
	import * as api from '#lib/api.js';
	import type { ReferenceInput } from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ReferenceForm from '#lib/components/editor/reference-form.svelte';
	import CollectionMembership from '#lib/components/editor/collection-membership.svelte';
	import AttachmentPanel from '#lib/components/attachments/attachment-panel.svelte';

	let { data }: PageProps = $props();
	let ref = data.reference;
	let actionError = $state<string | null>(null);
	let actionErrorCode = $state<string | null>(null);

	function showError(err: unknown) {
		actionError = err instanceof Error ? err.message : 'Something went wrong.';
		actionErrorCode = err instanceof api.ApiError ? `HTTP ${err.status}` : null;
	}

	let value = $state<ReferenceInput>({
		citationKey: ref.citationKey,
		entryType: ref.entryType,
		title: ref.title,
		authors: ref.authors ?? [],
		year: ref.year,
		date: ref.date,
		journal: ref.journal,
		booktitle: ref.booktitle,
		publisher: ref.publisher,
		volume: ref.volume,
		issue: ref.issue,
		pages: ref.pages,
		edition: ref.edition,
		doi: ref.doi,
		url: ref.url,
		isbn: ref.isbn,
		issn: ref.issn,
		abstract: ref.abstract,
		keywords: ref.keywords,
		language: ref.language,
		extra: ref.extra ?? {},
		tagIds: (ref.tags ?? []).map((t: { id: string }) => t.id)
	});
	async function save() {
		try {
			await api.updateReference(ref.id, value);
			await goto('/library');
		} catch (err) {
			showError(err);
		}
	}

	async function del() {
		if (!confirm('Delete reference?')) return;
		try {
			await api.deleteReference(ref.id);
			await goto('/library');
		} catch (err) {
			showError(err);
		}
	}
</script>

<div class="max-w-5xl space-y-4 p-4">
	{#if actionError}
		<div
			data-testid="editor-error"
			role="alert"
			class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
		>
			<p>{actionError}</p>
			{#if actionErrorCode}<p data-testid="editor-error-code" class="font-mono text-xs">
					{actionErrorCode}
				</p>{/if}
		</div>
	{/if}
	<ReferenceForm tags={data.tags} {value} />
	<CollectionMembership collections={data.collections} referenceId={ref.id} />
	<AttachmentPanel referenceId={ref.id} />

	<div class="flex flex-wrap gap-2">
		<Button data-testid="editor-save" onclick={save}>Save</Button>
		<Button variant="destructive" data-testid="editor-delete" onclick={del}>Delete</Button>
	</div>
</div>
