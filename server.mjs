import express from 'express'
import cors from 'cors'
import 'dotenv/config'

const app = express()
const port = Number(process.env.PORT || 4173)
const modelUrl = process.env.LLM_API_URL || 'http://127.0.0.1:8080/v1/chat/completions'

app.use(cors({ origin: true }))
app.use(express.json({ limit: '2mb' }))

app.post('/api/llm', async (req, res) => {
  const abort = new AbortController()
  req.on('close', () => abort.abort())

  try {
    const apiKey = process.env.LLM_API_KEY
    const response = await fetch(modelUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(req.body),
      signal: abort.signal,
    })

    res.status(response.status)
    res.setHeader('Content-Type', response.headers.get('content-type') || 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('X-Accel-Buffering', 'no')

    if (!response.body) {
      res.end(await response.text())
      return
    }

    const reader = response.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!res.write(value)) await new Promise(resolve => res.once('drain', resolve))
    }
    res.end()
  } catch (error) {
    if (abort.signal.aborted) return
    const message = error instanceof Error ? error.message : 'LLM connection failed'
    if (!res.headersSent) res.status(502).json({ error: message })
    else res.end(`data: {"error":"${message}"}\n\n`)
  }
})

app.use(express.static('dist'))
app.use((_req, res) => res.sendFile(new URL('./dist/index.html', import.meta.url).pathname))

app.listen(port, '0.0.0.0', () => {
  console.log(`Qwen web interface listening on http://0.0.0.0:${port}`)
  console.log(`Proxying to ${modelUrl}`)
})
