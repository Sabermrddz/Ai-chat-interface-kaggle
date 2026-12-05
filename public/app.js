(() => {
  'use strict';

  const CONVERSATIONS_KEY = 'qwen-conversations-v1';
  const ACTIVE_KEY = 'qwen-active-conversation-v1';
  const SETTINGS_KEY = 'qwen-chat-settings-v1';

  const $ = (selector) => document.querySelector(selector);
  const messagesEl = $('#messages');
  const emptyState = $('#emptyState');
  const conversationList = $('#conversationList');
  const inputEl = $('#messageInput');
  const sendButton = $('#sendButton');
  const stopButton = $('#stopButton');
  const scrollBottomButton = $('#scrollBottomButton');
  const sidebar = $('#sidebar');
  const sidebarBackdrop = $('#sidebarBackdrop');
  const statusDot = $('#statusDot');

  let conversations = loadJSON(CONVERSATIONS_KEY, []);
  let activeId = localStorage.getItem(ACTIVE_KEY);
  let settings = { ...{ systemPrompt: 'You are a helpful, concise assistant.', temperature: 0.7, maxTokens: 2048 }, ...loadJSON(SETTINGS_KEY, {}) };
  let abortController = null;
  let generating = false;
  let followOutput = true;

  marked.setOptions({ gfm: true, breaks: false });

  if (!Array.isArray(conversations)) conversations = [];
  if (!conversations.length) createConversation(false);
  if (!conversations.some((conversation) => conversation.id === activeId)) activeId = conversations[0].id;
  saveAll();
  syncSettingsUI();
  renderConversationList();
  renderMessages();
  resizeInput();
  checkHealth();
  setInterval(checkHealth, 30000);

  function loadJSON(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }

  function saveAll() {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
    localStorage.setItem(ACTIVE_KEY, activeId);
  }

  function activeConversation() {
    return conversations.find((conversation) => conversation.id === activeId) || null;
  }

  function createConversation(persist = true) {
    const conversation = {
      id: (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()),
      title: 'New chat',
      messages: [],
      createdAt: Date.now()
    };
    conversations.unshift(conversation);
    activeId = conversation.id;
    if (persist) saveAll();
    return conversation;
  }

  function deleteConversation(id) {
    if (generating && id === activeId) stopGeneration();
    conversations = conversations.filter((conversation) => conversation.id !== id);
    if (activeId === id) {
      activeId = conversations[0]?.id || null;
      if (!activeId) createConversation(false);
    }
    saveAll();
    renderConversationList();
    renderMessages();
  }

  function renameFromFirstUserMessage(conversation) {
    if (conversation.title !== 'New chat') return;
    const firstUser = conversation.messages.find((message) => message.role === 'user');
    if (!firstUser) return;
    conversation.title = firstUser.content.trim().replace(/\s+/g, ' ').slice(0, 38) || 'New chat';
  }

  function renderConversationList() {
    conversationList.replaceChildren();
    conversations.forEach((conversation) => {
      const item = document.createElement('div');
      item.className = `conversation-item${conversation.id === activeId ? ' active' : ''}`;

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'conversation-select';
      select.title = conversation.title;
      select.innerHTML = `<span class="conversation-title"></span>`;
      select.querySelector('.conversation-title').textContent = conversation.title;
      select.addEventListener('click', () => {
        if (generating) stopGeneration();
        activeId = conversation.id;
        saveAll();
        renderConversationList();
        renderMessages();
        closeSidebar();
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'delete-conversation';
      remove.setAttribute('aria-label', `Delete ${conversation.title}`);
      remove.title = 'Delete conversation';
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>';
      remove.addEventListener('click', () => deleteConversation(conversation.id));

      item.append(select, remove);
      conversationList.append(item);
    });
  }

  function escapeText(text) {
    const span = document.createElement('span');
    span.textContent = text;
    return span.innerHTML;
  }

  function renderAssistantContent(container, content) {
    const rawHtml = marked.parse(content || '');
    const cleanHtml = DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
    container.innerHTML = cleanHtml;

    container.querySelectorAll('pre code').forEach((block) => {
      hljs.highlightElement(block);
      const pre = block.closest('pre');
      const wrapper = document.createElement('div');
      wrapper.className = 'code-block';
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.append(pre);

      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.className = 'copy-code';
      copyButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5H5v11h3"/></svg><span>Copy</span>';
      copyButton.addEventListener('click', async () => {
        await copyText(block.textContent);
        copyButton.querySelector('span').textContent = 'Copied';
        setTimeout(() => { copyButton.querySelector('span').textContent = 'Copy'; }, 1400);
      });
      wrapper.append(copyButton);
    });
  }

  function renderMessages() {
    const conversation = activeConversation();
    messagesEl.replaceChildren();

    if (!conversation || !conversation.messages.length) {
      messagesEl.append(emptyState);
      emptyState.hidden = false;
      scrollBottomButton.classList.remove('visible');
      return;
    }

    emptyState.hidden = true;
    const column = document.createElement('div');
    column.className = 'message-column';

    conversation.messages.forEach((message, messageIndex) => {
      const row = document.createElement('div');
      row.className = `message-row ${message.role}`;

      if (message.role === 'user') {
        const bubble = document.createElement('div');
        bubble.className = 'user-bubble';
        bubble.textContent = message.content;
        row.append(bubble);
      } else {
        const assistant = document.createElement('div');
        assistant.className = 'assistant-message';

        if (message.reasoning) {
          const thinking = document.createElement('details');
          thinking.className = 'thinking';
          if (message.reasoningOpen) thinking.open = true;
          const summary = document.createElement('summary');
          summary.textContent = 'Thinking...';
          const reasoningBody = document.createElement('div');
          reasoningBody.className = 'thinking-content';
          reasoningBody.textContent = message.reasoning;
          thinking.append(summary, reasoningBody);
          thinking.addEventListener('toggle', () => {
            message.reasoningOpen = thinking.open;
            saveAll();
          });
          assistant.append(thinking);
        }

        const content = document.createElement('div');
        content.className = 'assistant-content';
        if (message.content) {
          renderAssistantContent(content, message.content);
        } else {
          content.innerHTML = '<div class="typing"><i></i><i></i><i></i></div>';
        }
        assistant.append(content);

        const actions = document.createElement('div');
        actions.className = 'message-actions';
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'message-action';
        copy.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5H5v11h3"/></svg><span>Copy</span>';
        copy.addEventListener('click', async () => {
          await copyText(message.content);
          copy.querySelector('span').textContent = 'Copied';
          setTimeout(() => { copy.querySelector('span').textContent = 'Copy'; }, 1400);
        });
        actions.append(copy);

        if (messageIndex === conversation.messages.length - 1) {
          const regenerate = document.createElement('button');
          regenerate.type = 'button';
          regenerate.className = 'message-action';
          regenerate.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v6h-6"/></svg><span>Regenerate</span>';
          regenerate.disabled = generating;
          regenerate.addEventListener('click', () => regenerateLastResponse());
          actions.append(regenerate);
        }
        assistant.append(actions);
        row.append(assistant);
      }
      column.append(row);
    });

    const error = column.querySelector('[data-error]');
    void error;
    messagesEl.append(column);
  }

  function appendError(message, retryable = true) {
    const existing = messagesEl.querySelector('.error-message');
    if (existing) existing.remove();

    const box = document.createElement('div');
    box.className = 'error-message';
    box.textContent = message;
    if (retryable) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Retry';
      retry.addEventListener('click', retryLastMessage);
      box.append(retry);
    }
    const column = messagesEl.querySelector('.message-column') || document.createElement('div');
    if (!column.className) {
      column.className = 'message-column';
      messagesEl.append(column);
    }
    column.append(box);
    if (followOutput) scrollToBottom();
  }

  function trimHistory(messages) {
    const systemPrompt = settings.systemPrompt.trim();
    const system = systemPrompt ? [{ role: 'system', content: systemPrompt }] : [];
    const finalHistory = [];

    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.role !== 'user' && message.role !== 'assistant') continue;
      if (message.role === 'assistant' && !message.content) continue;

      finalHistory.unshift({ role: message.role, content: message.content || '' });

      const answerReserve = Math.max(512, Number(settings.maxTokens) || 2048);
      const historyTokenLimit = Math.min(3000, Math.max(512, 4096 - answerReserve));
      const charLimit = historyTokenLimit * 4;
      const chars = system.reduce((sum, item) => sum + item.content.length, 0)
        + finalHistory.reduce((sum, item) => sum + item.content.length, 0);

      if (chars > charLimit) {
        finalHistory.shift();
        break;
      }
    }

    const kept = [...system, ...finalHistory];
    const latestUser = [...kept].reverse().find((message) => message.role === 'user');

    if (latestUser) {
      const answerReserve = Math.max(512, Number(settings.maxTokens) || 2048);
      const charLimit = Math.min(3000, Math.max(512, 4096 - answerReserve)) * 4;
      while (kept.reduce((sum, item) => sum + item.content.length, 0) > charLimit) {
        const removable = kept.findIndex((item, index) => index > 0 && item !== latestUser && item.role !== 'system');
        if (removable === -1) break;
        kept.splice(removable, 1);
      }
    }

    return kept;
  }

  async function sendMessage() {
    if (generating) return;
    const content = inputEl.value.trim();
    if (!content) return;

    const conversation = activeConversation();
    if (!conversation) return;

    conversation.messages.push({ role: 'user', content });
    conversation.messages.push({ role: 'assistant', content: '', reasoning: '', reasoningOpen: false });
    renameFromFirstUserMessage(conversation);
    inputEl.value = '';
    resizeInput();
    saveAll();
    renderConversationList();
    renderMessages();
    followOutput = true;
    await streamResponse(conversation);
  }

  async function regenerateLastResponse() {
    if (generating) return;
    const conversation = activeConversation();
    if (!conversation) return;
    const last = conversation.messages[conversation.messages.length - 1];
    if (last?.role === 'assistant') {
      conversation.messages.pop();
      saveAll();
      renderMessages();
      const assistant = { role: 'assistant', content: '', reasoning: '', reasoningOpen: false };
      conversation.messages.push(assistant);
      saveAll();
      renderMessages();
      followOutput = true;
      await streamResponse(conversation);
    }
  }

  async function retryLastMessage() {
    if (generating) return;
    const conversation = activeConversation();
    if (!conversation) return;
    const last = conversation.messages[conversation.messages.length - 1];
    if (last?.role === 'assistant') conversation.messages.pop();
    saveAll();
    await sendMessageFromRetry(conversation);
  }

  async function sendMessageFromRetry(conversation) {
    if (generating) return;
    const lastUserIndex = conversation.messages.map((message) => message.role).lastIndexOf('user');
    if (lastUserIndex < 0) return;
    const lastUser = conversation.messages[lastUserIndex];
    if (conversation.messages[lastUserIndex + 1]?.role !== 'assistant') {
      conversation.messages.splice(lastUserIndex + 1, 0, { role: 'assistant', content: '', reasoning: '', reasoningOpen: false });
    }
    followOutput = true;
    saveAll();
    renderMessages();
    await streamResponse(conversation);
  }

  async function streamResponse(conversation) {
    generating = true;
    stopButton.hidden = false;
    sendButton.disabled = true;
    abortController = new AbortController();

    const assistant = [...conversation.messages].reverse().find((message) => message.role === 'assistant');
    assistant.content = '';
    assistant.reasoning = '';
    assistant.reasoningOpen = false;

    let errorText = '';
    let reasoningStarted = false;

    try {
      const history = trimHistory(conversation.messages.filter((message) => message.role !== 'assistant' || message.content));
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, max_tokens: Number(settings.maxTokens) || 2048, temperature: Number(settings.temperature) ?? 0.7 }),
        signal: abortController.signal
      });

      if (!response.ok) {
        let detail = '';
        try { detail = (await response.json())?.error || ''; } catch {}
        if (response.status === 502) {
          throw new Error('Model server unreachable. Check that the Kaggle notebook and tunnel are running.', { cause: 'tunnel' });
        }
        throw new Error(detail ? `Server error (${response.status}): ${detail}` : `Server error (${response.status})`);
      }
      if (!response.body) throw new Error('The server did not provide a streaming response.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let renderScheduled = false;

      const scheduleRender = () => {
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(() => {
          renderScheduled = false;
          renderAssistantState(conversation, assistant);
          if (followOutput) scrollToBottom();
        });
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6).trim();
          if (!payload || payload === '[DONE]') continue;

          let parsed;
          try { parsed = JSON.parse(payload); } catch { continue; }
          const delta = parsed?.choices?.[0]?.delta;
          if (!delta) continue;

          if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
            reasoningStarted = true;
            assistant.reasoning += delta.reasoning_content;
            scheduleRender();
          }
          if (typeof delta.content === 'string' && delta.content) {
            if (reasoningStarted) assistant.reasoningOpen = false;
            assistant.content += delta.content;
            scheduleRender();
          }
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        const trimmed = buffer.trim();
        if (trimmed.startsWith('data: ') && trimmed.slice(6).trim() !== '[DONE]') {
          try {
            const parsed = JSON.parse(trimmed.slice(6).trim());
            const delta = parsed?.choices?.[0]?.delta;
            if (typeof delta?.reasoning_content === 'string') assistant.reasoning += delta.reasoning_content;
            if (typeof delta?.content === 'string') assistant.content += delta.content;
          } catch {}
        }
      }

      if (!assistant.content && !assistant.reasoning) throw new Error('The model returned an empty response.');
      saveAll();
      renderMessages();
    } catch (error) {
      if (error?.name === 'AbortError') {
        saveAll();
        renderMessages();
      } else {
        errorText = error instanceof Error ? error.message : 'Network error. Could not reach the model.';
        appendError(errorText, true);
        saveAll();
      }
    } finally {
      generating = false;
      abortController = null;
      stopButton.hidden = true;
      sendButton.disabled = !inputEl.value.trim();
      renderConversationList();
    }
  }

  function renderAssistantState(conversation, assistant) {
    if (conversation.id !== activeId) return;
    const rows = messagesEl.querySelectorAll('.message-row.assistant');
    const row = rows[rows.length - 1];
    if (!row) { renderMessages(); return; }

    let details = row.querySelector('.thinking');
    if (assistant.reasoning) {
      if (!details) {
        const assistantEl = row.querySelector('.assistant-message');
        details = document.createElement('details');
        details.className = 'thinking';
        const summary = document.createElement('summary');
        summary.textContent = 'Thinking...';
        const body = document.createElement('div');
        body.className = 'thinking-content';
        details.append(summary, body);
        assistantEl.insertBefore(details, assistantEl.firstChild);
      }
      details.open = assistant.reasoningOpen;
      details.querySelector('.thinking-content').textContent = assistant.reasoning;
    }

    const contentEl = row.querySelector('.assistant-content');
    if (assistant.content) renderAssistantContent(contentEl, assistant.content);
    else contentEl.innerHTML = '<div class="typing"><i></i><i></i><i></i></div>';
  }

  function stopGeneration() {
    if (abortController) abortController.abort();
  }

  function scrollToBottom() {
    messagesEl.scrollTo({ top: messagesEl.scrollHeight, behavior: 'smooth' });
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.append(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
  }

  async function checkHealth() {
    statusDot.className = 'status-dot';
    statusDot.title = 'Checking model status';
    statusDot.setAttribute('aria-label', 'Checking model status');
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (data.status !== 'ok') throw new Error();
      statusDot.className = 'status-dot ok';
      statusDot.title = 'Model reachable';
      statusDot.setAttribute('aria-label', 'Model reachable');
    } catch {
      statusDot.className = 'status-dot error';
      statusDot.title = 'Model unreachable';
      statusDot.setAttribute('aria-label', 'Model unreachable');
    }
  }

  function resizeInput() {
    inputEl.style.height = '40px';
    inputEl.style.height = `${Math.min(inputEl.scrollHeight, 192)}px`;
    sendButton.disabled = generating || !inputEl.value.trim();
  }

  function openSidebar() {
    sidebar.classList.add('open');
    sidebarBackdrop.classList.add('visible');
    $('#menuButton').setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.remove('visible');
    $('#menuButton').setAttribute('aria-expanded', 'false');
  }

  function syncSettingsUI() {
    $('#systemPrompt').value = settings.systemPrompt;
    $('#temperature').value = String(settings.temperature);
    $('#temperatureOutput').textContent = String(settings.temperature);
    $('#maxTokens').value = String(settings.maxTokens);
  }

  $('#newChatButton').addEventListener('click', () => {
    if (generating) stopGeneration();
    createConversation();
    renderConversationList();
    renderMessages();
    closeSidebar();
    inputEl.focus();
  });
  $('#menuButton').addEventListener('click', openSidebar);
  sidebarBackdrop.addEventListener('click', closeSidebar);
  $('#settingsButton').addEventListener('click', () => $('#settingsDialog').showModal());
  $('#headerSettingsButton').addEventListener('click', () => $('#settingsDialog').showModal());
  $('#closeSettingsButton').addEventListener('click', () => $('#settingsDialog').close());
  $('#cancelSettingsButton').addEventListener('click', () => $('#settingsDialog').close());

  $('#temperature').addEventListener('input', (event) => {
    $('#temperatureOutput').textContent = event.target.value;
  });

  $('#settingsForm').addEventListener('submit', (event) => {
    event.preventDefault();
    settings = {
      systemPrompt: $('#systemPrompt').value,
      temperature: Number($('#temperature').value),
      maxTokens: Math.min(4096, Math.max(16, Number($('#maxTokens').value) || 2048))
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    syncSettingsUI();
    $('#settingsDialog').close();
  });

  inputEl.addEventListener('input', resizeInput);
  inputEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
  sendButton.addEventListener('click', sendMessage);
  stopButton.addEventListener('click', stopGeneration);
  scrollBottomButton.addEventListener('click', () => { followOutput = true; scrollToBottom(); });

  messagesEl.addEventListener('scroll', () => {
    const distance = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight;
    followOutput = distance < 80;
    scrollBottomButton.classList.toggle('visible', !followOutput);
  });
})();
