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

	let value = $state<ReferenceInput>({
		citationKey: ref.citationKey,
		entryType: ref.entryType,
		title: ref.title,
		authors: ref.authors,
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
		extra: ref.extra,
		tagIds: (ref.tags ?? []).map((t: { id: string }) => t.id)
	});
	let formValue = $state(value);

	async function save() {
		await api.updateReference(ref.id, formValue);
		await goto('/library');
	}

	async function del() {
		if (!confirm('Delete reference?')) return;
		await api.deleteReference(ref.id);
		await goto('/library');
	}
</script>

<div class="max-w-5xl space-y-4 p-4">
	<ReferenceForm
		tags={data.tags}
		{value}
		onChange={(v: ReferenceInput) => {
			formValue = v;
		}}
	/>
	<CollectionMembership collections={data.collections} referenceId={ref.id} />
	<AttachmentPanel referenceId={ref.id} />

	<div class="flex flex-wrap gap-2">
		<Button data-testid="editor-save" onclick={save}>Save</Button>
		<Button variant="destructive" data-testid="editor-delete" onclick={del}>Delete</Button>
	</div>
</div>
