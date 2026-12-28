<script lang="ts">
	import { goto } from '$app/navigation';
	import type { PageProps } from './$types';
	import * as api from '#lib/api.js';
	import type { ReferenceInput } from '#lib/api.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import ReferenceForm from '#lib/components/editor/reference-form.svelte';

	let { data }: PageProps = $props();
	let value = $state<ReferenceInput>({ citationKey: '', tagIds: [] });
	let formValue = $state(value);

	async function save() {
		await api.createReference(formValue);
		await goto('/library');
	}
</script>

<div class="max-w-5xl">
	<ReferenceForm
		tags={data.tags}
		{value}
		onChange={(v: ReferenceInput) => {
			formValue = v;
		}}
	/>

	<div class="px-6 pb-6">
		<Button data-testid="editor-save" onclick={save}>Save</Button>
	</div>
</div>
