# GrowWatch Backend

Node.js + TypeScript GraphQL API (Express, Apollo Server, Mongoose) for the GrowWatch plant journal. See [CLAUDE.md](../CLAUDE.md) for architecture, modules and environment variables.

## Installation

```bash
npm install
cp .env.example .env
```

Requires MongoDB (default `mongodb://localhost:27017/smart-greenhouse`, override with `MONGODB_URI`).

## Development

```bash
npm run dev     # ts-node
npm run build   # tsc -> dist/
npm start       # run compiled output
npm test        # vitest
```

## Endpoints

- `POST /graphql` - GraphQL API (HTTP only)
- `POST /auth/google` - Google sign-in token exchange
- `GET /api/cron/tick` - drives the reminder scheduler; requires `CRON_SECRET`
- `GET /health` - health check

## Environment Variables

See `.env.example`. `JWT_SECRET` is required in production.

## Troubleshooting

**CORS issues:** add the frontend origin to `CORS_ORIGINS`.

**Rate limiting keyed on the wrong IP behind Vercel:** set the same `PROXY_SECRET` on the backend and the Vercel proxy.

## License

MIT
