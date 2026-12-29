<script lang="ts">
	import type { PageProps } from './$types';
	import { Button } from '#lib/components/ui/button/index.js';

	let { data }: PageProps = $props();
	type DeviceState = 'idle' | 'approving' | 'approved' | 'error';
	let phase: DeviceState = $state('idle' as DeviceState);
	let message = $state('');

	async function approve() {
		phase = 'approving';
		try {
			const res = await fetch('/api/extension/device/approve', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ code: data.code })
			});
			if (!res.ok) {
				phase = 'error';
				const body = (await res.json()) as { error?: string };
				message = body.error ?? `HTTP ${res.status}`;
				return;
			}
			phase = 'approved';
		} catch (e) {
			phase = 'error';
			message = e instanceof Error ? e.message : String(e);
		}
	}
</script>

<div class="mx-auto max-w-md space-y-4 p-6">
	<h1 class="text-lg font-semibold">Connect browser extension</h1>
	{#if phase === 'approved'}
		<p class="text-sm text-muted-foreground">
			Approved. You can close this tab — the extension picks the connection up automatically.
		</p>
	{:else if data.code === ''}
		<p class="text-sm text-muted-foreground">Missing device code.</p>
	{:else}
		<p class="text-sm text-muted-foreground">
			Your browser extension is requesting access. Code:
			<code class="font-mono text-xs">{data.code.slice(0, 12)}…</code>
		</p>
		<Button data-testid="device-approve" onclick={approve} disabled={phase === 'approving'}>
			{phase === 'approving' ? 'Approving…' : 'Approve'}
		</Button>
		{#if phase === 'error'}
			<p class="text-sm text-destructive">{message}</p>
		{/if}
	{/if}
</div>
