<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
</script>

<svelte:head>
	<title>Pergamum</title>
</svelte:head>

<main class="max-w-2xl p-8 mx-auto">
	<h1 class="text-2xl font-semibold">Pergamum</h1>
	<p class="mt-2 text-muted-foreground">
		Own-software reference manager — capture, organize, cite. Scaffold phase (Phase 1).
	</p>
	<div class="mt-6 gap-3 flex items-center">
		<Button onclick={() => (window.location.href = '/health')}>Health check</Button>
		<a href={resolve('/health')} class="underline">/health JSON</a>
	</div>
</main>
