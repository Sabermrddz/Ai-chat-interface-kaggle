# Kaggle setup

Run this in a Kaggle notebook terminal or notebook cell.

## 1. Build llama.cpp

```bash
!apt-get update -qq
!apt-get install -y build-essential cmake git
%cd /kaggle/working
!git clone https://github.com/ggerganov/llama.cpp.git
%cd llama.cpp
!cmake -B build -DLLAMA_CUDA=ON
!cmake --build build --config Release -j
```

Place the GGUF file under `/kaggle/working/models/`.

## 2. Start llama-server

```bash
cd /kaggle/working/llama.cpp
./build/bin/llama-server \
  --model /kaggle/working/models/Qwen4-35B-A3B-Uncensored-Q4_K_M.gguf \
  --host 0.0.0.0 --port 8080 \
  --n-gpu-layers 99 --ctx-size 8192 \
  --parallel 1 --cont-batching
```

Verify:

```bash
curl http://127.0.0.1:8080/v1/models
```

The model is loaded once and stays resident while `llama-server` runs.

## 3. Expose port 8080

Use one of these tunnel options inside Kaggle:

- Cloudflare Quick Tunnel:

```bash
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /tmp/cloudflared
chmod +x /tmp/cloudflared
/tmp/cloudflared tunnel --url http://127.0.0.1:8080
```

Copy the generated `https://...trycloudflare.com` URL. Its base is the public base URL, not `localhost` in your browser.

- ngrok:

```bash
ngrok http 8080
```

Set `LLM_API_URL` to `<public-base>/v1/chat/completions` in the web application's `.env` file.

## 4. Browser connection

Never use `http://localhost:8080` on your Windows computer; that address refers to your computer. Use the public tunnel URL for the deployed interface or set:

```env
LLM_API_URL=https://your-tunnel.trycloudflare.com/v1/chat/completions
```

If the browser is hosted on a public HTTPS server, also use an HTTPS tunnel. Use `VITE_LLM_API_URL=/api/llm` with the included production server so browser requests stay same-origin.
