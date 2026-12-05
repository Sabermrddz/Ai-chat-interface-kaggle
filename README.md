# Qwen Chat

A modern React chat interface for a locally running llama.cpp Qwen model.

## Requirements

- Node.js 20+
- llama.cpp `llama-server`
- A public HTTPS tunnel or a browser-reachable URL for remote Kaggle access

## Install

```powershell
cd "C:\Users\sober\Desktop\kaggle interface"
copy .env.example .env
npm install
```

For local development, `VITE_LLM_API_URL=/api/llm` uses Vite's proxy. Set `VITE_LLM_API_URL` directly to a public tunnel URL to bypass the proxy.

## Start llama-server on Kaggle

```bash
cd /kaggle/working/llama.cpp
./build/bin/llama-server \
  --model /kaggle/working/models/Qwen4-35B-A3B-Uncensored-Q4_K_M.gguf \
  --host 0.0.0.0 --port 8080 \
  --n-gpu-layers 99 --ctx-size 8192 \
  --parallel 1 --cont-batching
```

Keep this process running. It loads the model once and serves the OpenAI-compatible endpoint.

## Expose the model

Start a tunnel on Kaggle:

```bash
/tmp/cloudflared tunnel --url http://127.0.0.1:8080
```

Copy the public `https://...trycloudflare.com` URL. Set this in `.env`:

```env
LLM_API_URL=https://YOUR-TUNNEL/v1/chat/completions
VITE_LLM_API_URL=/api/llm
LLM_API_KEY=
```

Do not use `localhost:8080` in your Windows browser. `localhost` refers to the browser's computer, not Kaggle.

## Start the web application

Development:

```powershell
npm run dev
```

Open `http://localhost:5173`.

Production:

```powershell
npm run build
node server.mjs
```

Open `http://localhost:4173`, or expose it with your own HTTPS tunnel.

## API key

Most llama.cpp servers do not require a key. If `--api-key` is configured, set `LLM_API_KEY` in `.env` for server-side requests or `VITE_LLM_API_KEY` for direct browser requests.
