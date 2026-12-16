# Phase 0 setup: laptop, home server, Cloudflare

Do these in order. Each part ends with a check; don't move on until it passes.
Phase 0 is done when every box in **Gate check** at the bottom is ticked.

Hostnames used below. For now they live on `hi5arun.com` (Cloudflare account hi5arun4ai). To move to `swarupsnxt.com` later, replace the domain in `infra/.env` (`N8N_HOST`), `edge/webhook-inbox/wrangler.toml`, the tunnel's public hostnames and the Access applications.

| Hostname | Points to | Who can reach it |
| --- | --- | --- |
| `app.hi5arun.com` | the dashboard (`web:3000`) | Only you, through Cloudflare Access |
| `ingest.hi5arun.com` | the dashboard (`web:3000`), used only by the webhook inbox | Only the Worker, with an Access service token |
| `hooks.hi5arun.com` | the Cloudflare Worker webhook inbox | Vendors (Meta, SMS vendor, ...) |
| `n8n.hi5arun.com` | n8n editor (`n8n:5678`) | Only you, through Cloudflare Access |
| `status.hi5arun.com` | Uptime Kuma (`uptime-kuma:3001`) | Only you, through Cloudflare Access |

> If the Project 1 plan already pointed `hooks.hi5arun.com` at n8n through the tunnel, remove that
> public hostname first. From now on vendors call the Worker, and the Worker forwards to the core.

---

## Part A. Laptop (Asus, Windows)

1. Install, if missing: **Git**, **Node.js 22 LTS**, **Docker Desktop** (with the WSL 2 backend), **VS Code** with the Claude Code extension.
2. In a terminal: `corepack enable` (this gives you `pnpm`).
3. Clone the repo with GitHub Desktop, open the folder in VS Code, then in the VS Code terminal:

   ```bash
   pnpm install
   copy .env.example .env            # macOS/Linux: cp .env.example .env
   docker compose -f infra/compose.dev.yml up -d
   pnpm db:migrate
   pnpm db:seed                      # prints the Swarups tenant id and a test connection id
   pnpm dev
   ```

**Check:** <http://localhost:3000> shows the Engage page and <http://localhost:3000/api/health> shows `"ok":true`.
`pnpm test` passes.

---

## Part B. Cloudflare

You need the Cloudflare account that holds `hi5arun.com`.

### B1. Tunnel

1. Cloudflare dashboard > **Zero Trust** > **Networks** > **Tunnels** > **Create a tunnel** > **Cloudflared**. Name it `engage-home`.
2. On the install screen, copy only the **token** (the long string after `--token`). It goes into `infra/.env` on the server as `CLOUDFLARE_TUNNEL_TOKEN`. Don't run their install command; Docker runs cloudflared for us.
3. Add **Public hostnames** for the tunnel:

   Enter the service as a full URL; Cloudflare's current form rejects a bare `web:3000`.

   | Subdomain | Service URL |
   | --- | --- |
   | `app` | `http://web:3000` |
   | `ingest` | `http://web:3000` |
   | `n8n` | `http://n8n:5678` |
   | `status` | `http://uptime-kuma:3001` |

### B2. Access (login wall)

1. **Zero Trust** > **Access** > **Applications** > **Add an application** > **Self-hosted**.
   Create one for `app.hi5arun.com`, `n8n.hi5arun.com` and `status.hi5arun.com`, each with a policy **Allow** > **Emails** > your email. You'll log in with a one-time code sent to that email.
2. **Access** > **Service credentials** > **Service tokens** > **Create**, name `webhook-inbox`. Save the **Client ID** and **Client Secret** (shown once).
3. Add a fourth application for `ingest.hi5arun.com` with one policy: action **Service Auth**, include **Service Token** `webhook-inbox`.

### B3. Webhook inbox Worker

From the laptop, in the repo:

```bash
cd edge/webhook-inbox
pnpm exec wrangler login
pnpm exec wrangler d1 create engage-webhook-inbox     # copy the database_id it prints into wrangler.toml
pnpm db:init                                    # creates the events table in D1
pnpm exec wrangler secret put EDGE_SIGNING_SECRET     # paste the same value as in infra/.env on the server
pnpm exec wrangler secret put META_VERIFY_TOKEN       # any long random string; you'll type it into Meta later
pnpm exec wrangler secret put ACCESS_CLIENT_ID        # from B2 step 2
pnpm exec wrangler secret put ACCESS_CLIENT_SECRET    # from B2 step 2
pnpm run deploy                                  # plain `pnpm deploy` is a different pnpm command
```

Generate secrets with `openssl rand -hex 32` (Git Bash has `openssl`).

**Check:** <https://hooks.hi5arun.com/health> returns `{"ok":true}`.

### B4. R2 bucket for off-site backups (optional, recommended)

**R2** > **Create bucket** `engage-backups`. Then **Manage R2 API tokens** > create a token with *Object Read & Write* on that bucket. Keep the access key, secret and endpoint for Part C step 6.

---

## Part C. Home server

Assumes Ubuntu or Debian with Docker and the Compose plugin already installed.

1. **External drive for backups.** Plug it in, find it with `lsblk`, and mount it permanently at `/mnt/backup` (add it to `/etc/fstab` by UUID). Then `sudo mkdir -p /mnt/backup/engage && sudo chown $USER /mnt/backup/engage`.
2. **Get the code:** `git clone https://github.com/hi5arun4ai/swarups-engage.git ~/swarups-engage && cd ~/swarups-engage/infra`
3. **Secrets:** `cp .env.example .env`, then fill every empty value. Use `openssl rand -hex 32` for each password and key. `EDGE_SIGNING_SECRET` must match the Worker secret.
   Keep a copy of this file in your password manager: without `N8N_ENCRYPTION_KEY` n8n credentials can't be restored.
4. **Allow the server to pull images.** On GitHub: Settings > Developer settings > Personal access tokens (classic) > scope `read:packages` only. Then on the server:
   `echo <token> | docker login ghcr.io -u <github-username> --password-stdin`
   (Images appear after the first successful run of the CI workflow on `main`.)
5. **Start:** `docker compose pull && docker compose up -d`, then `docker compose ps`. All services should be `running` or `healthy`, and `migrate` should show `Exited (0)`.
6. **Off-site copy (optional):** `sudo apt install rclone`, run `rclone config`, create a remote named `r2` of type *S3 > Cloudflare* with the keys from B4, and set `RCLONE_REMOTE=r2:engage-backups` in `.env`.
7. **Nightly backup:** `crontab -e` and add
   `30 2 * * * $HOME/swarups-engage/infra/scripts/backup.sh >> $HOME/engage-backup.log 2>&1`
8. **Prove restore works:** `./scripts/backup.sh && ./scripts/restore-test.sh`. It must end with `RESTORE TEST PASSED`.
9. **Uptime Kuma:** open `https://status.hi5arun.com`, create the admin user, and add monitors:
   `https://hooks.hi5arun.com/health`, `http://web:3000/api/health`, `http://worker:3001/health`, `http://n8n:5678/healthz`.
   Add a Telegram notification (Settings > Notifications) so outages reach your phone.

10. **Create tenant #1 and a test connection** (once). The database has no public port, so run this on the server; it prints the connection id used in the gate check:

    ```bash
    docker compose exec -T postgres psql -U engage_owner -d engage <<'SQL'
    insert into tenants (slug, name) values ('swarups', 'Swarups NXT') on conflict (slug) do nothing;
    insert into channel_connections (tenant_id, channel, vendor, display_name)
    select id, 'webchat', 'engage', 'Website chat' from tenants where slug = 'swarups'
    returning id;
    SQL
    ```

**Updating later:** `cd ~/swarups-engage && git pull && cd infra && docker compose pull && docker compose up -d`.

**Power:** set the laptop BIOS to power on after AC loss if it supports it, and keep the lid-close action as "do nothing". A small UPS is the cheapest reliability upgrade.

---

## Gate check (Phase 0 is done when all pass)

- [ ] `https://app.hi5arun.com` asks for the Access login, then shows the Engage page.
- [ ] `https://app.hi5arun.com/api/health` shows `"database":"ok","redis":"ok"`.
- [ ] Webhook path works end to end. From the laptop, with the connection id from Part C step 10:

  ```bash
  curl -X POST -H "content-type: application/json" -d '{"hello":"engage"}' https://hooks.hi5arun.com/hooks/webchat/<connection-id>
  ```

  It answers `ok`, and on the server `docker compose logs worker --tail 5` shows `event ...: tenant ..., webchat via engage`.
- [ ] Outage test: `docker compose stop web`, send the curl again (it still answers `ok`), wait 2 minutes, `docker compose start web`. Within a few minutes the worker log shows the event. No message lost.
- [ ] `./scripts/restore-test.sh` prints `RESTORE TEST PASSED`.
- [ ] Uptime Kuma shows all four monitors green, and a test Telegram alert arrived.
