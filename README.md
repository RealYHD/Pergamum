# Pergamum

Own-software, self-hostable reference manager — **capture by DOI, organize, and cite**, with cloud sync across machines. Open source (MIT).

> Phase 1 scaffold: SvelteKit app shell, PostgreSQL + Drizzle, Better Auth (OIDC-ready), shadcn-svelte UI kit. No Zotero integration — see the build plan for the full roadmap.

## Stack

- [SvelteKit 3](https://svelte.dev/docs/kit) (Svelte 5, TypeScript, Vite) — all-in-one: server routes are the API
- [Tailwind CSS v4](https://tailwindcss.com) + [shadcn-svelte](https://shadcn-svelte.com) (vega preset) — component kit
- [Better Auth](https://better-auth.com) — OIDC sign-in (Keycloak-compatible) + email/password dev fallback
- [Drizzle ORM](https://orm.drizzle.team) + PostgreSQL 18 (docker compose)

## Dev setup

```sh
npm install          # dependencies
npm run db:up        # start PostgreSQL (docker compose, host port 5433)
npm run db:migrate   # apply migrations
npm run dev          # http://localhost:5173
```

- `GET /health` — liveness + DB check
- `GET /api/auth/*` — Better Auth handler. OIDC sign-in activates when `OIDC_ISSUER`, `OIDC_CLIENT_ID`, and `OIDC_CLIENT_SECRET` are set (see `.env.example`); the Keycloak client must register the redirect URI `<baseURL>/api/auth/callback/keycloak`.

## MCP endpoint

`POST /api/mcp` speaks [Streamable HTTP MCP](https://modelcontextprotocol.io) (stateless: one transport per request; `GET`/`DELETE` return 405). Auth is a Pergamum personal access token in the `Authorization` header — accepted raw (Trilium/ETAPI convention) or with a `Bearer ` prefix. Tools wrap the same services as the REST API:

| tool                               | purpose                                     |
| ---------------------------------- | ------------------------------------------- |
| `search_references`                | search the library by key/title/author text |
| `get_reference`                    | fetch one reference by citation key         |
| `add_reference`                    | add a reference (citationKey required)      |
| `list_styles` / `list_collections` | bundled CSL styles / collections            |
| `render_citations`                 | render keys + bibliography in a CSL style   |

Client config example:

```json
{
	"mcpServers": {
		"pergamum": {
			"type": "http",
			"url": "https://pergamum.example.com/api/mcp",
			"headers": { "Authorization": "pgt_..." }
		}
	}
}
```

## Scripts

| script                                           | purpose                                   |
| ------------------------------------------------ | ----------------------------------------- |
| `npm run dev`                                    | dev server                                |
| `npm run build` / `preview`                      | production build (node adapter) / preview |
| `npm run check`                                  | svelte-check                              |
| `npm run lint` / `format`                        | prettier + eslint / prettier write        |
| `npm test`                                       | vitest unit tests                         |
| `npm run db:up` / `db:down`                      | PostgreSQL container                      |
| `npm run db:generate` / `db:migrate` / `db:push` | Drizzle migrations                        |

## License

MIT — see [LICENSE](LICENSE).
