<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import type { LayoutData } from './$types';
	import { goto } from '$app/navigation';
	import { authClient } from '#lib/auth-client.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	async function signOut() {
		await authClient.signOut();
		await goto('/login');
	}

	// Hydration marker for E2E: onMount only runs client-side.
	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
	});
</script>

<svelte:head>
	<title>Pergamum</title>
</svelte:head>

<div class="min-h-screen bg-background text-foreground">
	<header class="border-b">
		<div class="max-w-6xl gap-4 px-4 py-3 mx-auto flex items-center justify-between">
			<a href="/library" class="text-lg font-semibold">Pergamum</a>
			<nav class="gap-4 text-sm flex items-center">
				<a href="/library">Library</a>
				<a href="/cite">Cite</a>
				<a href="/settings">Settings</a>
				<span class="text-muted-foreground">{data.user.email}</span>
				<Button variant="outline" size="sm" onclick={signOut}>Sign out</Button>
			</nav>
		</div>
	</header>
	<main class="max-w-6xl px-4 py-6 mx-auto">{@render children()}</main>
</div>
