# ATMOSPHERE

A living digital planet: an interactive Earth with real weather, ocean, earthquake, climate, satellite and space weather data. Every value shows its source and age.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. No keys are needed. Copy `.env.example` to `.env.local` to add the optional ones.

## Check it

| Command | What it does |
| --- | --- |
| `npm run typecheck` and `npm run lint` | Code checks |
| `npm test` | Unit tests, offline |
| `npm run build` then `npm run test:e2e` | User journeys on a production build |
| `npm run test:live` | Global fields against the live providers |
| `npm run smoke -- http://localhost:3000` | Every API route against live data |
| `npm run geo` | Rebuild the bundled geography |
| `npm run docs` | Rebuild `DATA_SOURCES.md` |

## Read more

- [FEATURE_REGISTRY.md](FEATURE_REGISTRY.md): what works, and what does not
- [DATA_SOURCES.md](DATA_SOURCES.md): every dataset, its limits and licence
- [ARCHITECTURE.md](ARCHITECTURE.md): how it is built and why
- [ROADMAP.md](ROADMAP.md): what comes next

Pushing to `main` deploys to Vercel. Database changes are in `supabase/migrations`.

This is not a warning service. In an emergency follow your national authorities.
