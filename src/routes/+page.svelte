<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';

	onMount(() => {
		void goto('/library', { replaceState: true });
	});
</script>

<p class="p-8 text-muted-foreground">Redirecting to your library…</p>
