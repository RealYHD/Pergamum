<script lang="ts">
	import type { PageProps } from './$types';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { authClient } from '#lib/auth-client.js';

	let { data }: PageProps = $props();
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
	let errorCode = $state<string | null>(null);
	let busy = $state(false);

	// Hydration marker for E2E: onMount only runs client-side.
	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
	});

	async function submit() {
		busy = true;
		error = null;
		errorCode = null;
		try {
			const result =
				mode === 'signin'
					? await authClient.signIn.email({ email, password })
					: await authClient.signUp.email({ email, password, name: name || email });
			if (result.error) {
				error = result.error.message ?? 'authentication failed';
				errorCode = result.error.code ?? null;
			} else await goto('/library');
		} finally {
			busy = false;
		}
	}

	async function signInWithOidc() {
		busy = true;
		error = null;
		errorCode = null;
		try {
			// better-auth 1.x: the base client's signIn.oauth2 posts to
			// /sign-in/oauth2, but the genericOAuth server plugin only registers
			// the core /sign-in/social endpoint (verified against the live pod:
			// the oauth2 route 404s). Call the real endpoint and follow the
			// returned authorize URL ourselves; the server sets the state/PKCE
			// cookies on that response.
			const res = await fetch('/api/auth/sign-in/social', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ provider: 'keycloak', callbackURL: '/library' })
			});
			const data = (await res.json()) as { url?: string; code?: string; message?: string };
			if (!res.ok || !data.url) {
				// Never swallow: friendly line for the user, status+code for devs.
				error =
					'Could not start single sign-on. Please try again, or check that the identity provider is reachable.';
				errorCode = `${res.status}${data.code ? ` · ${data.code}` : ''}`;
				return;
			}
			window.location.assign(data.url);
		} catch (err) {
			error =
				'Could not start single sign-on. Please try again, or check that the identity provider is reachable.';
			errorCode = err instanceof Error ? err.message : 'network error';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Sign in — Pergamum</title>
</svelte:head>

<main class="flex min-h-screen items-center justify-center p-6">
	<Card class="w-full max-w-sm">
		<CardHeader>
			<CardTitle>Pergamum</CardTitle>
			<CardDescription>
				{mode === 'signin' ? 'Sign in to your library' : 'Create your account'}
			</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-4">
			<form class="flex flex-col gap-3" onsubmit={submit}>
				{#if mode === 'signup'}
					<div class="grid gap-1.5">
						<Label for="login-name">Name</Label>
						<Input id="login-name" data-testid="login-name" bind:value={name} />
					</div>
				{/if}
				<div class="grid gap-1.5">
					<Label for="login-email">Email</Label>
					<Input
						id="login-email"
						data-testid="login-email"
						type="email"
						required
						bind:value={email}
					/>
				</div>
				<div class="grid gap-1.5">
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
					<div class="grid gap-1" data-testid="login-error" role="alert">
						<p class="text-sm text-destructive">{error}</p>
						{#if errorCode}
							<p class="font-mono text-xs text-muted-foreground" data-testid="login-error-code">
								{errorCode}
							</p>
						{/if}
					</div>
				{/if}
				<Button type="submit" data-testid="login-submit" disabled={busy}>
					{mode === 'signin' ? 'Sign in' : 'Sign up'}
				</Button>
			</form>
			{#if data.allowSignup}
				<Button
					variant="outline"
					data-testid="signup-toggle"
					onclick={() => (mode = mode === 'signin' ? 'signup' : 'signin')}
				>
					{mode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
				</Button>
			{/if}
			<Button variant="outline" data-testid="oidc-button" onclick={signInWithOidc}>
				Sign in with OIDC
			</Button>
		</CardContent>
	</Card>
</main>
