/**
 * Clean Math Copy - Background Service Worker (Manifest V3)
 */
const DEFAULT_SETTINGS = {
  enabled: true,
  htmlMode: 'semantic',
  subFallback: 'plain',
  limitStyle: 'arrow',
  fixDegree: true,
  showToast: true
};

const MENU_ID = 'clean-math-copy-selection';
const MENU_WORD_MATHML_ID = 'clean-math-copy-word-mathml';

function updateBadge(enabled) {
  chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  if (!enabled) {
    chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(DEFAULT_SETTINGS, (current) => {
    chrome.storage.sync.set(Object.assign({}, DEFAULT_SETTINGS, current));
    updateBadge(current.enabled !== false);
  });

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: '乾淨複製（自動轉換上下標／度數／公式）',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: MENU_WORD_MATHML_ID,
      title: '複製為 Word 原生公式（保留完整分數與積分排版）',
      contexts: ['selection']
    });
  });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.sync.get({ enabled: true }, (items) => {
    updateBadge(items.enabled !== false);
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.enabled) {
    updateBadge(changes.enabled.newValue !== false);
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || typeof tab.id !== 'number') return;

  const opts = typeof info.frameId === 'number' ? { frameId: info.frameId } : undefined;
  if (info.menuItemId === MENU_ID) {
    chrome.tabs.sendMessage(tab.id, { type: 'CLEAN_COPY_NOW' }, opts, () => {
      void chrome.runtime.lastError;
    });
  } else if (info.menuItemId === MENU_WORD_MATHML_ID) {
    chrome.tabs.sendMessage(tab.id, { type: 'COPY_WORD_MATHML' }, opts, () => {
      void chrome.runtime.lastError;
    });
  }
});
