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
		<div
			class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
		>
			<a href="/library" class="text-lg font-semibold">Pergamum</a>
			<nav class="flex flex-wrap items-center gap-3 text-sm">
				<a href="/library">Library</a>
				<a href="/cite">Cite</a>
				<a href="/settings">Settings</a>
				<span class="max-w-[10rem] truncate text-muted-foreground">{data.user.email}</span>
				<Button variant="outline" size="sm" onclick={signOut}>Sign out</Button>
			</nav>
		</div>
	</header>
	<main class="mx-auto max-w-6xl px-4 py-6">{@render children()}</main>
</div>
