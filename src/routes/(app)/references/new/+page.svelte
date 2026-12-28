<script lang="ts">
	import { goto } from '$app/navigation';
	import type { PageProps } from './$types';
	import * as api from '#lib/api.js';
	import type { ReferenceInput } from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ReferenceForm from '#lib/components/editor/reference-form.svelte';

	let { data }: PageProps = $props();
	let value = $state<ReferenceInput>({ citationKey: '', tagIds: [], authors: [], extra: {} });

	async function save() {
		await api.createReference(value);
		await goto('/library');
	}
</script>

<div class="max-w-5xl">
	<ReferenceForm tags={data.tags} {value} />

	<div class="px-6 pb-6">
		<Button data-testid="editor-save" onclick={save}>Save</Button>
	</div>
</div>
