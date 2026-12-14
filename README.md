# Swarups NXT Engage

One branded dashboard where a business runs all its customer messaging (WhatsApp, web chat, SMS, RCS, voice, AI bots), whichever vendor carries each channel underneath. Swarups NXT is tenant #1.

- Plan and roadmap: https://claude.ai/artifact/857ncpr1dDx26dA5vhLFcZ
- Setup (laptop, home server, Cloudflare): [docs/phase-0-setup.md](docs/phase-0-setup.md)
- Conventions for contributors and Claude Code: [CLAUDE.md](CLAUDE.md)

## How a message gets in

```
Vendor ──webhook──> Cloudflare Worker (hooks.swarupsnxt.com)
                     │ stores in D1, answers the vendor at once
                     │ forwards with HMAC signature + Access service token
                     ▼
            Cloudflare Tunnel ──> web /api/internal/inbound
                                   │ verifies signature, stores once, queues
                                   ▼
                                 worker ──> resolve tenant ──> (Phase 1) adapter, inbox, contacts
```

If the home server is down, events wait in D1 and the Worker retries every minute with backoff.

## Quick start (laptop)

```bash
pnpm install
cp .env.example .env
docker compose -f infra/compose.dev.yml up -d
pnpm db:migrate && pnpm db:seed
pnpm dev            # web on :3000, worker health on :3001
```

## Status

Phase 0 (foundations). See the plan for what comes next.
