// TrackSplit Studio — service worker.
// Responsibilities: tab-capture handshake, offscreen lifecycle, widget injection.

const OFFSCREEN_URL = 'offscreen.html';
const ISLAND_SCRIPT = 'island.js';

const POPUP_URL = chrome.runtime.getURL('popup.html');
const OFFSCREEN_DOC_URL = chrome.runtime.getURL('offscreen.html');

const POPUP_MESSAGES = new Set([
  'start-recording', 'stop-recording', 'stems-split', 'get-state',
  'model-status', 'model-download', 'apply-trim', 'export-audio',
  'license-status', 'show-widget',
]);
const CONTENT_MESSAGES = new Set([
  'get-state', 'start-recording', 'stop-recording', 'stems-split', 'export-audio',
]);

function isPopup(sender) {
  return sender?.id === chrome.runtime.id && !sender.tab && sender.url === POPUP_URL;
}

function isOffscreen(sender) {
  return sender?.id === chrome.runtime.id && !sender.tab && sender.url === OFFSCREEN_DOC_URL;
}

function isWidgetContent(sender) {
  return sender?.id === chrome.runtime.id && typeof sender.tab?.id === 'number';
}

let lastOffscreenActivity = Date.now();

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
  });
  if (contexts.length) return;
  const reasons = chrome.offscreen.Reason
    ? [chrome.offscreen.Reason.USER_MEDIA, chrome.offscreen.Reason.WORKERS]
    : ['USER_MEDIA', 'WORKERS'];
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons,
    justification: 'Capture audio from the active tab and run stem separation in a worker',
  });
}

function getMediaStreamId(tabId) {
  return new Promise((resolve, reject) => {
    try {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
        const error = chrome.runtime.lastError;
        if (error || !streamId) {
          reject(new Error(error?.message || 'Impossible de capturer cet onglet'));
          return;
        }
        resolve(streamId);
      });
    } catch (error) {
      reject(error);
    }
  });
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} a expiré`)), ms)),
  ]);
}

async function toOffscreen(message) {
  lastOffscreenActivity = Date.now();
  await ensureOffscreen();
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await chrome.runtime.sendMessage({ ...message, target: 'offscreen' });
    } catch (error) {
      lastError = error;
      // The offscreen document can still be loading its module scripts.
      if (!/Receiving end|does not exist/i.test(error.message || '')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  throw lastError;
}

async function resolveTabId(tabId) {
  if (typeof tabId === 'number') return tabId;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (typeof tab?.id !== 'number') throw new Error('Aucun onglet actif');
  return tab.id;
}

async function showWidget(tabId, respond) {
  try {
    const id = await resolveTabId(tabId);
    let alive = false;
    try {
      alive = (await chrome.tabs.sendMessage(id, { type: 'widget-pulse' }))?.ok === true;
    } catch {
      alive = false;
    }
    if (!alive) {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: [ISLAND_SCRIPT] });
    }
    await chrome.tabs.sendMessage(id, { type: 'open-island' });
    respond?.({ ok: true });
  } catch (error) {
    respond?.({ ok: false, error: error.message });
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!message || typeof message.type !== 'string') return false;

  // The offscreen document asks the service worker to close it once idle.
  if (message.type === 'idle-close') {
    if (!isOffscreen(sender)) return false;
    // Ignore a stale close if activity resumed while the message was in flight.
    if (Date.now() - lastOffscreenActivity < 2000) return false;
    chrome.offscreen.closeDocument().catch(() => {});
    return false;
  }

  const fromPopup = isPopup(sender);
  const fromContent = isWidgetContent(sender);
  if (!fromPopup && !fromContent) return false;
  if (fromPopup && !POPUP_MESSAGES.has(message.type)) return false;
  if (fromContent && !CONTENT_MESSAGES.has(message.type)) return false;

  switch (message.type) {
    case 'start-recording': {
      (async () => {
        try {
          let tabId;
          if (fromContent) {
            // A widget can only capture the tab it is injected into.
            tabId = sender.tab.id;
            if (typeof message.tabId === 'number' && message.tabId !== tabId) {
              throw new Error('Onglet cible invalide');
            }
          } else {
            tabId = message.tabId ??
              (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
          }
          if (typeof tabId !== 'number') throw new Error('Aucun onglet actif');
          // Prefer the stream ID obtained in the popup click (user gesture).
          const streamId = message.streamId || await withTimeout(getMediaStreamId(tabId), 8000, 'Capture');
          const tab = await chrome.tabs.get(tabId).catch(() => undefined);
          await withTimeout(toOffscreen({
            type: 'start-recording',
            streamId,
            preferences: message.preferences ?? { sampleRate: 44100, channels: 'stereo' },
            tabName: message.tabName || tab?.title || '',
          }), 8000, 'Offscreen');
          respond({ ok: true });
        } catch (error) {
          respond({ ok: false, error: error.message });
        }
      })();
      return true;
    }

    case 'stop-recording': {
      toOffscreen({ type: 'stop-recording' }).catch(() => {});
      return false;
    }

    case 'stems-split': {
      toOffscreen({ type: 'stems-run', job: message }).catch((error) => {
        chrome.runtime.sendMessage({
          type: 'stems-job',
          job: {
            recordingId: message.recordingId,
            kind: 'error',
            message: error.message,
          },
        }).catch(() => {});
      });
      return false;
    }

    case 'show-widget': {
      showWidget(message.tabId, respond);
      return true;
    }

    case 'get-state':
    case 'model-status':
    case 'model-download':
    case 'apply-trim':
    case 'export-audio': {
      toOffscreen(message).then(respond).catch((error) => {
        respond({ ok: false, error: error.message });
      });
      return true;
    }

    case 'license-status': {
      // This clone has no paid gating: every feature is available.
      respond({ unlocked: true });
      return false;
    }

    default:
      return false;
  }
});

// Broadcasts from the offscreen document must be relayed to injected widgets:
// runtime.sendMessage does not reach content scripts.
const WIDGET_EVENTS = new Set([
  'recording-state',
  'recording-saved',
  'recording-silent',
  'recording-updated',
  'model-status',
  'stems-job',
  'export-done',
]);

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || !WIDGET_EVENTS.has(message.type)) return false;
  if (!isOffscreen(sender)) return false;
  chrome.tabs.query({}).then((tabs) => {
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
  }).catch(() => {});
  return false;
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-widget' && typeof tab?.id === 'number') {
    showWidget(tab.id);
  }
});
