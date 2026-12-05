import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Copy, Menu, Plus, Square, Trash2 } from 'lucide-react'

type Message = { role: 'user' | 'assistant'; content: string }
type Conversation = { id: string; title: string; messages: Message[] }

const storageKey = 'qwen-conversations-v1'

function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) || '[]') } catch { return [] }
  })
  const [activeId, setActiveId] = useState<string>(() => {
    const saved = localStorage.getItem(storageKey)
    try { return JSON.parse(saved || '[]')[0]?.id || '' } catch { return '' }
  })
  const [input, setInput] = useState('')
  const [generating, setGenerating] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const active = conversations.find(c => c.id === activeId)

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(conversations)) }, [conversations])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [active?.messages, generating])

  const newChat = () => {
    if (generating) abortRef.current?.abort()
    const id = crypto.randomUUID()
    setConversations(prev => [{ id, title: 'New chat', messages: [] }, ...prev])
    setActiveId(id)
    setError('')
    setSidebarOpen(false)
  }

  const deleteChat = (id: string) => {
    setConversations(prev => {
      const next = prev.filter(c => c.id !== id)
      if (activeId === id) setActiveId(next[0]?.id || '')
      return next
    })
  }

  const stopGeneration = () => abortRef.current?.abort()

  const sendMessage = async () => {
    const prompt = input.trim()
    if (!prompt || generating) return

    let id = activeId
    let history = active?.messages || []
    if (!id) {
      id = crypto.randomUUID()
      setConversations(prev => [{ id, title: 'New chat', messages: [] }, ...prev])
      setActiveId(id)
    }

    const userMessage: Message = { role: 'user', content: prompt }
    const nextHistory = [...history, userMessage]
    setConversations(prev => prev.map(c => c.id === id ? {
      ...c,
      title: c.title === 'New chat' ? prompt.slice(0, 35) : c.title,
      messages: nextHistory,
    } : c))
    setInput('')
    setError('')
    setGenerating(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const apiUrl = import.meta.env.VITE_LLM_API_URL || '/api/llm'
      const apiKey = import.meta.env.VITE_LLM_API_KEY || ''
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model: 'Qwen4-35B-A3B-Uncensored',
          messages: nextHistory,
          stream: true,
          temperature: 0.7,
        }),
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`Server returned ${response.status} ${response.statusText}`)
      if (!response.body) throw new Error('Streaming is not supported by this connection')

      setConversations(prev => prev.map(c => c.id === id
        ? { ...c, messages: [...nextHistory, { role: 'assistant', content: '' }] }
        : c))

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const assistantChunks: string[] = []

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed.startsWith('data:')) continue
          const data = trimmed.slice(5).trim()
          if (!data || data === '[DONE]') continue
          try {
            const parsed = JSON.parse(data)
            const content = parsed.choices?.[0]?.delta?.content
            if (typeof content === 'string') {
              assistantChunks.push(content)
              const assistantText = assistantChunks.join('')
              setConversations(prev => prev.map(c => c.id === id
                ? { ...c, messages: [...nextHistory, { role: 'assistant', content: assistantText }] }
                : c))
            }
          } catch { /* ignore partial events */ }
        }
      }
      if (assistantChunks.length === 0) throw new Error('The model returned an empty response')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'Could not connect to the model')
    } finally {
      setGenerating(false)
      abortRef.current = null
    }
  }

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text)
  }

  return (
    <div className="h-dvh bg-[#0f1013] text-[#ececf1] flex overflow-hidden">
      {sidebarOpen && <button aria-label="Close sidebar" className="fixed inset-0 z-20 bg-black/60 md:hidden" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed md:relative z-30 h-full w-[280px] shrink-0 border-r border-white/5 bg-[#17181c] flex flex-col transition-transform ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="p-3">
          <button onClick={newChat} className="w-full h-11 px-3 flex items-center gap-3 rounded-lg border border-white/10 hover:bg-white/5 text-sm"><Plus size={18} /> New chat</button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-3">
          {conversations.map(chat => (
            <div key={chat.id} className={`group flex items-center rounded-lg ${chat.id === activeId ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'}`}>
              <button onClick={() => { setActiveId(chat.id); setSidebarOpen(false) }} className="flex-1 min-w-0 px-3 py-2.5 text-left text-sm truncate">{chat.title}</button>
              <button aria-label="Delete conversation" onClick={() => deleteChat(chat.id)} className="mr-2 p-1.5 opacity-0 group-hover:opacity-100 text-white/50 hover:text-white"><Trash2 size={14} /></button>
            </div>
          ))}
        </nav>
        <div className="p-3 border-t border-white/5 text-xs text-white/40">Qwen4 · llama.cpp</div>
      </aside>

      <main className="relative flex-1 min-w-0 flex flex-col">
        <header className="h-14 flex items-center justify-between px-4 border-b border-white/5 md:hidden">
          <button onClick={() => setSidebarOpen(true)} aria-label="Open sidebar"><Menu size={21} /></button>
          <span className="text-sm font-medium">Qwen Chat</span><div className="w-5" />
        </header>

        <section className="flex-1 overflow-y-auto">
          {!active?.messages.length ? (
            <div className="h-full flex items-center justify-center px-5">
              <div className="text-center">
                <div className="mx-auto mb-5 w-12 h-12 rounded-2xl bg-white text-black flex items-center justify-center font-bold">Q</div>
                <h1 className="text-xl font-semibold">How can I help you?</h1>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto px-4 py-6 space-y-7">
              {active.messages.map((message, index) => (
                <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {message.role === 'assistant' ? (
                    <div className="group max-w-[92%]">
                      <div className="markdown text-[15px] leading-7 text-[#d7d7dc]">
                        {message.content ? <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}
                          components={{
                            pre: ({ children }) => <div className="code-block relative"><button onClick={() => copyText(String((children as any)?.props?.children || '').trim())} className="copy-code" title="Copy code"><Copy size={14} /></button>{children}</div>,
                          }}
                        >{message.content}</ReactMarkdown> : <span className="typing"><i /><i /><i /></span>}
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#2b2d31] px-4 py-2.5 text-[15px] leading-6">{message.content}</div>
                  )}
                </div>
              ))}
              {error && <div className="rounded-lg border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>}
              <div ref={bottomRef} />
            </div>
          )}
        </section>

        <div className="px-3 pb-3 md:px-5 md:pb-5">
          <div className="max-w-3xl mx-auto">
            {generating && <button onClick={stopGeneration} className="mx-auto mb-2 h-9 px-3 flex items-center gap-2 rounded-full border border-white/10 bg-[#17181c] text-sm hover:bg-[#222329]"><Square size={12} fill="currentColor" /> Stop generation</button>}
            <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-[#24262b] p-2 shadow-2xl focus-within:border-white/20">
              <textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
                placeholder="Message Qwen..."
                rows={1}
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-white/35"
              />
              <button onClick={sendMessage} disabled={!input.trim() || generating} className="mb-0.5 h-9 w-9 shrink-0 rounded-xl bg-white text-black disabled:bg-white/10 disabled:text-white/30 flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </button>
            </div>
            <p className="hidden md:block text-center text-[11px] text-white/25 mt-2">Qwen can make mistakes. Check important information.</p>
          </div>
        </div>
      </main>
    </div>
  )
}

export default App
