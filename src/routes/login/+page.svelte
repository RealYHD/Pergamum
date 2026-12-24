<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { authClient } from '#lib/auth-client.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		Card,
		CardContent,
		CardDescription,
		CardHeader,
		CardTitle
	} from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';

	let mode = $state<'signin' | 'signup'>('signin');
	let email = $state('');
	let password = $state('');
	let name = $state('');
	let error = $state<string | null>(null);
	let busy = $state(false);

	// Hydration marker for E2E: onMount only runs client-side.
	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
	});

	async function submit() {
		busy = true;
		error = null;
		try {
			const result =
				mode === 'signin'
					? await authClient.signIn.email({ email, password })
					: await authClient.signUp.email({ email, password, name: name || email });
			if (result.error) error = result.error.message ?? 'authentication failed';
			else await goto('/library');
		} finally {
			busy = false;
		}
	}

	async function signInWithOidc() {
		busy = true;
		error = null;
		try {
			// The generic-OAuth client plugin is absent in this better-auth
			// version; the base client only exposes oauth2 when the server
			// plugin is reachable. Guard so the button degrades honestly.
			const signIn = authClient.signIn as unknown as {
				oauth2?: (opts: { provider: string; callbackURL: string }) => Promise<unknown>;
			};
			if (typeof signIn.oauth2 !== 'function') {
				error = 'OIDC sign-in is not configured on this client';
				return;
			}
			await signIn.oauth2({ provider: 'keycloak', callbackURL: '/library' });
		} catch (err) {
			error = err instanceof Error ? err.message : 'OIDC sign-in failed';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Sign in — Pergamum</title>
</svelte:head>

<main class="p-6 flex min-h-screen items-center justify-center">
	<Card class="max-w-sm w-full">
		<CardHeader>
			<CardTitle>Pergamum</CardTitle>
			<CardDescription>
				{mode === 'signin' ? 'Sign in to your library' : 'Create your account'}
			</CardDescription>
		</CardHeader>
		<CardContent class="gap-4 flex flex-col">
			<form class="gap-3 flex flex-col" onsubmit={submit}>
				{#if mode === 'signup'}
					<div class="gap-1.5 grid">
						<Label for="login-name">Name</Label>
						<Input id="login-name" data-testid="login-name" bind:value={name} />
					</div>
				{/if}
				<div class="gap-1.5 grid">
					<Label for="login-email">Email</Label>
					<Input
						id="login-email"
						data-testid="login-email"
						type="email"
						required
						bind:value={email}
					/>
				</div>
				<div class="gap-1.5 grid">
					<Label for="login-password">Password</Label>
					<Input
						id="login-password"
						data-testid="login-password"
						type="password"
						required
						bind:value={password}
					/>
				</div>
				{#if error}
					<p class="text-sm text-destructive" data-testid="login-error">{error}</p>
				{/if}
				<Button type="submit" data-testid="login-submit" disabled={busy}>
					{mode === 'signin' ? 'Sign in' : 'Sign up'}
				</Button>
			</form>
			<Button
				variant="outline"
				data-testid="signup-toggle"
				onclick={() => (mode = mode === 'signin' ? 'signup' : 'signin')}
			>
				{mode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
			</Button>
			<Button variant="outline" data-testid="oidc-button" onclick={signInWithOidc}>
				Sign in with OIDC
			</Button>
		</CardContent>
	</Card>
</main>
