// Injected by the service worker: hosts the on-page widget iframe and bridges
// its postMessage protocol to extension runtime messages.
(() => {
  if (window.__sampleCloneIslandInstalled) return;
  window.__sampleCloneIslandInstalled = true;

  const FRAME_ID = 'sample-clone-island-frame';
  const NONCE = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  let frame = null;
  let state = { recording: false, startedAt: null, modelStatus: { status: 'unknown' } };

  function ensureFrame() {
    if (frame && document.contains(frame)) return frame;
    frame = document.createElement('iframe');
    frame.id = FRAME_ID;
    frame.src = `${chrome.runtime.getURL('island.html')}#nonce=${encodeURIComponent(NONCE)}`;
    frame.title = 'TrackSplit Studio';
    frame.setAttribute('allowtransparency', 'true');
    Object.assign(frame.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      width: '300px',
      height: '320px',
      border: '0',
      borderRadius: '14px',
      zIndex: '2147483647',
      boxShadow: '0 12px 40px rgba(0,0,0,.35)',
      background: 'transparent',
    });
    (document.body || document.documentElement).appendChild(frame);
    return frame;
  }

  function post(type, payload = {}) {
    frame?.contentWindow?.postMessage({ source: 'sample-clone', nonce: NONCE, type, ...payload }, '*');
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== frame?.contentWindow) return;
    const data = event.data;
    if (data?.source !== 'sample-clone-island' || data?.nonce !== NONCE) return;

    if (data.type === 'ready') {
      post('state', { state });
      return;
    }
    if (data.type === 'close') {
      if (frame) frame.style.display = 'none';
      return;
    }
    if (data.type === 'command') {
      let result = { ok: true };
      try {
        switch (data.command) {
          case 'get-state':
            result = await chrome.runtime.sendMessage({ type: 'get-state' });
            if (result?.ok) state = { ...state, ...result };
            post('state', { state });
            break;
          case 'start-recording':
            result = await chrome.runtime.sendMessage({ type: 'start-recording' });
            break;
          case 'stop-recording':
            result = await chrome.runtime.sendMessage({ type: 'stop-recording' });
            break;
          case 'split':
            result = await chrome.runtime.sendMessage({
              type: 'stems-split',
              job: data.payload?.job,
            });
            break;
          case 'export':
            result = await chrome.runtime.sendMessage({
              type: 'export-audio',
              ...(data.payload || {}),
            });
            break;
          default:
            throw new Error(`Commande inconnue: ${data.command}`);
        }
      } catch (error) {
        result = { ok: false, error: error.message };
      }
      post('command-result', { id: data.id, result });
    }
  });

  const forwarded = new Set([
    'recording-state',
    'recording-saved',
    'recording-silent',
    'recording-updated',
    'model-status',
    'stems-job',
    'export-done',
  ]);

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!message || typeof message.type !== 'string') return false;
    if (sender?.id !== chrome.runtime.id || sender.tab) return false;
    if (message.type === 'widget-pulse') {
      respond({ ok: true });
      return false;
    }
    if (message.type === 'open-island') {
      const element = ensureFrame();
      element.style.display = 'block';
      post('state', { state });
      respond?.({ ok: true });
      return false;
    }
    if (forwarded.has(message.type)) {
      if (message.type === 'recording-state') state = { ...state, ...message };
      if (message.type === 'model-status') state = { ...state, modelStatus: message.status };
      post('state-event', { event: message });
    }
    return false;
  });
})();
