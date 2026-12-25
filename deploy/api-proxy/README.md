# ITAMS backend host (`api-alphamead-itams.vercel.app`)

This folder is the source of the tiny Vercel project that owns
**https://api-alphamead-itams.vercel.app** — the permanent address of the API & Backend
Showcase.

`vercel.json` rewrites every path to the main ITAMS deployment, so the browser
address bar stays on `api-alphamead-itams.vercel.app` while the real app (routes, server
actions, database access) is served by `alphamead-itams.vercel.app`. Nothing is built
here: it is one rewrite rule, no build step, no secrets.

The app trusts this host through `experimental.serverActions.allowedOrigins` in
`next.config.ts`. Sign-out uses a relative redirect so it stays on whichever
host the browser used.

## Redeploying the proxy

Only needed when `vercel.json` changes. The project is not Git-connected, so
push-to-deploy for the app does not touch it.

```powershell
cd deploy/api-proxy
npx vercel link --yes --scope <your-vercel-scope> --project api-alphamead-itams
npx vercel --prod --yes
```

The legacy aliases (`api-itams.vercel.app`, `api-alpha-itams.vercel.app`) have
been removed; `api-alphamead-itams.vercel.app` is the only backend address.