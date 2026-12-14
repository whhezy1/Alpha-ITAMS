# ITAMS backend host (`api-itams.vercel.app`)

This folder is the source of the tiny Vercel project that owns
**https://api-itams.vercel.app** — the permanent address of the API & Backend
Showcase.

`vercel.json` rewrites every path to the main ITAMS deployment, so the browser
address bar stays on `api-itams.vercel.app` while the real app (routes, server
actions, database access) is served by `alpha-mead-itams`. Nothing is built
here: it is one rewrite rule, no build step, no secrets.

The app trusts this host through `experimental.serverActions.allowedOrigins` in
`next.config.ts`. Sign-out uses a relative redirect so it stays on whichever
host the browser used.

## Redeploying the proxy

Only needed when `vercel.json` changes. The project is not Git-connected, so
push-to-deploy for the app does not touch it.

```powershell
cd deploy/api-proxy
npx vercel link --yes --scope wheezy3 --project api-itams
npx vercel --prod --yes
```

`api-alpha-itams.vercel.app` is the old address; it 307-redirects to
`https://api-itams.vercel.app` so old bookmarks still land in the right place.
