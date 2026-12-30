<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import type { LayoutData } from './$types';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { authClient } from '#lib/auth-client.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue
	} from '#lib/components/ui/select/index.js';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	async function signOut() {
		await authClient.signOut();
		await goto('/login');
	}

	// Library switcher seam: pin the chosen library via ?libraryId= while
	// keeping every other query param on the current page intact.
	function switchLibrary(libraryId: string) {
		const params = new SvelteURLSearchParams(page.url.searchParams.toString());
		params.set('libraryId', libraryId);
		void goto(`${page.url.pathname}?${params.toString()}`);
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
				{#if data.libraries.length >= 2}
					<Select
						type="single"
						value={data.activeLibraryId}
						onValueChange={(v: string | null) => {
							if (v && v !== data.activeLibraryId) switchLibrary(v);
						}}
					>
						<SelectTrigger size="sm" aria-label="Library" data-testid="library-switcher">
							<SelectValue placeholder="Library" />
						</SelectTrigger>
						<SelectContent>
							{#each data.libraries as library (library.id)}
								<SelectItem value={library.id} label={library.name}>{library.name}</SelectItem>
							{/each}
						</SelectContent>
					</Select>
				{/if}
				<span class="max-w-[10rem] truncate text-muted-foreground">{data.user.email}</span>
				<Button variant="outline" size="sm" onclick={signOut}>Sign out</Button>
			</nav>
		</div>
	</header>
	<main class="mx-auto max-w-6xl px-4 py-6">{@render children()}</main>
</div>
