<script lang="ts">
	import * as api from '#lib/api.js';
	import type {
		CollectionSummary,
		ReferenceInput,
		ReferenceSummary,
		TagSummary
	} from '#lib/api.js';
	import { goto } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import Maximize2Icon from '@lucide/svelte/icons/maximize-2';
	import {
		Sheet,
		SheetContent,
		SheetFooter,
		SheetHeader,
		SheetTitle
	} from '#lib/components/ui/sheet/index.js';
	import ReferenceForm from './reference-form.svelte';
	import CollectionMembership from './collection-membership.svelte';
	import AttachmentPanel from '#lib/components/attachments/attachment-panel.svelte';

	let {
		open = $bindable(false),
		reference,
		tags,
		collections,
		role = 'editor',
		libraryId,
		onMutated
	}: {
		open?: boolean;
		reference: ReferenceSummary;
		tags: TagSummary[];
		collections: CollectionSummary[];
		/** Library role; viewers get a read-only drawer (save/delete disabled). */
		role?: 'owner' | 'editor' | 'viewer';
		/** Library the reference belongs to; included in the "Open as page" URL. */
		libraryId?: string;
		/** Called after a successful save or delete so the list can refresh. */
		onMutated?: () => void | Promise<void>;
	} = $props();

	const readOnly = $derived(role === 'viewer');

	function draftFrom(ref: ReferenceSummary): ReferenceInput {
		return {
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
		};
	}

	// The parent mounts this component keyed by reference.id, so this
	// one-time draft build from the prop is correct for the whole session.
	let value = $state(draftFrom(reference));
	let saving = $state(false);
	let actionError = $state<string | null>(null);
	let actionErrorCode = $state<string | null>(null);

	function showError(err: unknown) {
		actionError = err instanceof Error ? err.message : 'Something went wrong.';
		actionErrorCode = err instanceof api.ApiError ? `HTTP ${err.status}` : null;
	}

	async function save() {
		if (readOnly || saving) return;
		saving = true;
		try {
			await api.updateReference(reference.id, value);
			open = false;
			await onMutated?.();
		} catch (err) {
			showError(err);
		} finally {
			saving = false;
		}
	}

	async function del() {
		if (readOnly) return;
		if (!confirm('Delete reference?')) return;
		try {
			await api.deleteReference(reference.id);
			open = false;
			await onMutated?.();
		} catch (err) {
			showError(err);
		}
	}
</script>

<Sheet bind:open>
	<SheetContent data-testid="edit-drawer" class="gap-0 p-0">
		<SheetHeader class="flex-row items-center justify-between px-6 pt-6 pb-4">
			<SheetTitle>Edit reference</SheetTitle>
			<Button
				variant="ghost"
				size="sm"
				data-testid="open-as-page"
				aria-label="Open edit UI as a full page"
				onclick={() =>
					goto(`/references/${reference.id}${libraryId ? `?libraryId=${libraryId}` : ''}`)}
			>
				<Maximize2Icon />
				Open as page
			</Button>
		</SheetHeader>

		<div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
			{#if actionError}
				<div
					data-testid="drawer-error"
					role="alert"
					class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
				>
					<p>{actionError}</p>
					{#if actionErrorCode}<p data-testid="drawer-error-code" class="font-mono text-xs">
							{actionErrorCode}
						</p>{/if}
				</div>
			{/if}

			<ReferenceForm {tags} {value} />
			<CollectionMembership {collections} referenceId={reference.id} />
			<AttachmentPanel referenceId={reference.id} />
		</div>

		<SheetFooter class="border-t bg-popover px-6 py-4">
			<Button
				variant="destructive"
				data-testid="drawer-delete"
				disabled={saving || readOnly}
				onclick={del}
			>
				Delete
			</Button>
			<Button
				variant="outline"
				data-testid="drawer-cancel"
				disabled={saving}
				onclick={() => (open = false)}
			>
				Cancel
			</Button>
			<Button data-testid="drawer-save" disabled={saving || readOnly} onclick={save}>Save</Button>
		</SheetFooter>
	</SheetContent>
</Sheet>
