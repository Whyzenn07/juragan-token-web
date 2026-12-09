# Juragan Token — Cloudflare Workers Streaming AI Gateway

Worker khusus untuk melayani endpoint inferensi AI **tanpa batas timeout 26–30 detik** Netlify Free, sehingga sesi panjang **Claude Code CLI** (`/v1/messages`) dan **OpenAI Codex CLI** (`/v1/responses`) tidak terputus di tengah respons (`Connection lost mid-response`).

## Secrets Wajib

Pasang di **Cloudflare Dashboard → Workers & Pages → `juragan-token-gateway` → Settings → Variables and Secrets** *(atau lewat CLI `wrangler secret put`)*:

- `SUPABASE_SECRET_KEY`: Service Role / Secret Key Supabase proyek `nzcblpzianzbgbwglhxc.supabase.co`.
- `UPSTREAM_ENGINE_KEY`: Master API Key (`sk-...`) server upstream.

### Secrets Opsional
- `GEMINI_API_KEY`: Direct fallback Google AI Studio untuk `/v1beta/models/*`.
- `ANTHROPIC_BACKUP_BASE_URL`, `ANTHROPIC_BACKUP_API_KEY`, `ANTHROPIC_BACKUP_MODEL`: Jalur cadangan jika upstream utama mengalami `503`/`529`.

## Cara Deploy Ulang (Jika Mengubah `src/index.mjs`)

```powershell
cd workers/ai-gateway
npx wrangler deploy
```

## URL Live Worker
`https://juragan-token-gateway.juragantoken-gw.workers.dev`

## Uji Cepat Healthcheck

```powershell
node -e "fetch('https://juragan-token-gateway.juragantoken-gw.workers.dev/health').then(r=>r.text()).then(console.log)"
```

*(Catatan Windows 10: gunakan Node.js `fetch()` saat verifikasi manual ke `*.workers.dev` karena `curl.exe` Schannel bawaan Windows 10 dapat menolak TLS `*.workers.dev`, sedangkan Node.js, Claude Code CLI, dan Codex CLI berjalan normal).*
