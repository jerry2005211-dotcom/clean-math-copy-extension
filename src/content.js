/**
 * Clean Math Copy - Content Script
 * Intercepts copy events on webpages containing superscripts, subscripts,
 * degree signs, KaTeX, MathJax, Wikipedia math, MathML, or [$T_g$]-style LaTeX,
 * and puts clean plain text + semantic rich HTML into the clipboard.
 */
(function () {
  'use strict';

  const Converter = window.CleanMathConverter;
  if (!Converter) return;

  let settings = Object.assign({}, Converter.DEFAULT_SETTINGS);

  // Load saved settings from chrome.storage.sync
  function loadSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(Converter.DEFAULT_SETTINGS, (items) => {
        if (items) {
          settings = Object.assign({}, Converter.DEFAULT_SETTINGS, items);
        }
      });

      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        for (const key of Object.keys(changes)) {
          if (Object.prototype.hasOwnProperty.call(Converter.DEFAULT_SETTINGS, key)) {
            settings[key] = changes[key].newValue;
          }
        }
      });
    }
  }

  loadSettings();

  const MATH_WIDGET_SELECTOR = [
    '.katex-display',
    '.katex',
    'mjx-container',
    '.MathJax_Display',
    '.MathJax',
    '.mwe-math-element',
    '.math-inline',
    '.math-block',
    '[data-math]',
    '[data-latex]',
    '[data-tex]',
    '[data-formula]',
    'math'
  ].join(',');

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK'
  ]);

  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIALOG',
    'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV',
    'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL'
  ]);

  const CODE_EDITOR_SELECTOR =
    '.monaco-editor, .CodeMirror, .cm-editor, .ace_editor, [data-testid="code-editor"]';

  function isInsideEditableOrEditor(node) {
    if (!node) return false;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
    if (el.closest('input, textarea')) return true;
    if (el.closest(CODE_EDITOR_SELECTOR)) return true;
    return false;
  }

  /**
   * Check whether an element is an atomic math widget, and if so, extract its { plain, html }.
   * Returns null if not a math widget.
   */
  function extractMathWidget(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = el.tagName.toUpperCase();

    // 1. Custom data attributes (Gemini .math-inline[data-math], Zhihu img[data-formula], etc.)
    const dataLatex =
      el.getAttribute('data-math') ||
      el.getAttribute('data-latex') ||
      el.getAttribute('data-tex') ||
      el.getAttribute('data-formula');
    if (dataLatex && dataLatex.trim()) {
      return Converter.parseLatex(dataLatex, settings);
    }

    // 2. KaTeX (.katex or .katex-display)
    if (el.classList.contains('katex') || el.classList.contains('katex-display')) {
      const ann = el.querySelector(
        'annotation[encoding="application/x-tex"], annotation[encoding="application/x-latex"], annotation'
      );
      if (ann && ann.textContent && ann.textContent.trim()) {
        return Converter.parseLatex(ann.textContent, settings);
      }
      const mathEl = el.querySelector('math');
      if (mathEl) {
        return Converter.convertMathML(mathEl, settings);
      }
    }

    // 3. Wikipedia / MediaWiki (.mwe-math-element)
    if (el.classList.contains('mwe-math-element')) {
      const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation');
      if (ann && ann.textContent && ann.textContent.trim()) {
        return Converter.parseLatex(ann.textContent, settings);
      }
      const mathEl = el.querySelector('math');
      if (mathEl) {
        return Converter.convertMathML(mathEl, settings);
      }
      const img = el.querySelector('img[alt]');
      if (img && img.alt && img.alt.trim()) {
        return Converter.parseLatex(img.alt, settings);
      }
    }

    // 4. MathJax v3 / v4 (mjx-container)
    if (tag === 'MJX-CONTAINER') {
      const mathEl = el.querySelector('mjx-assistive-mml math, math');
      if (mathEl) {
        return Converter.convertMathML(mathEl, settings);
      }
      const aria = el.getAttribute('aria-label');
      if (aria && aria.trim()) {
        return Converter.parseLatex(aria, settings);
      }
    }

    // 5. MathJax v2 (.MathJax / .MathJax_Display)
    if (el.classList.contains('MathJax') || el.classList.contains('MathJax_Display')) {
      const next = el.nextElementSibling;
      if (next && next.tagName === 'SCRIPT' && /^math\/tex/i.test(next.type || '')) {
        return Converter.parseLatex(next.textContent || '', settings);
      }
      const mathEl = el.querySelector('.MJX_Assistive_MathML math, math');
      if (mathEl) {
        return Converter.convertMathML(mathEl, settings);
      }
    }

    // 6. Native MathML <math>
    if (tag === 'MATH') {
      return Converter.convertMathML(el, settings);
    }

    // 7. Fallback math <img> with LaTeX alt text (Wikipedia fallback, Codecogs, LaTeX images)
    if (tag === 'IMG') {
      const alt = el.getAttribute('alt') || '';
      const cls = el.className || '';
      if (
        /mwe-math|tex|latex|math|formula/i.test(cls) ||
        /^\s*(\{\\displaystyle|\[\$|\$\$|\\\[|\\\()/.test(alt) ||
        (/^\s*\$[^$]+\$\s*$/.test(alt) && Converter.looksLikeInlineMath(alt.trim().slice(1, -1)))
      ) {
        if (alt.trim()) {
          return Converter.parseLatex(alt, settings);
        }
      }
    }

    return null;
  }

  /**
   * Find the outermost atomic math widget ancestor for a node (so partial selections
   * inside KaTeX/MathJax expand cleanly to the full math expression).
   */
  function findOutermostMathWidget(node) {
    let cur = node && node.nodeType === Node.ELEMENT_NODE ? node : node && node.parentElement;
    let found = null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.matches && cur.matches(MATH_WIDGET_SELECTOR)) {
        found = cur;
      }
      cur = cur.parentElement;
    }
    return found;
  }

  /**
   * Detect whether an element is visually a superscript or subscript
   * (either semantic <sup>/<sub> or CSS vertical-align: super/sub).
   */
  function getScriptRole(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SUP') return 'sup';
    if (tag === 'SUB') return 'sub';

    // Check inline style or computed style for CSS-based super/sub
    try {
      const style = window.getComputedStyle(el);
      if (!style) return null;
      if (style.display === 'block' || style.display === 'flex' || style.display === 'grid') {
        return null;
      }
      const va = style.verticalAlign;
      if (va === 'super') return 'sup';
      if (va === 'sub') return 'sub';
    } catch (_) {
      // Ignore cross-origin or detached style errors
    }
    return null;
  }

  function isElementHidden(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    const tag = el.tagName.toUpperCase();
    if (SKIP_TAGS.has(tag)) return true;

    // Hidden assistive layers inside math renderers if somehow reached directly
    if (
      el.classList.contains('katex-mathml') ||
      el.classList.contains('MJX_Assistive_MathML') ||
      el.classList.contains('MathJax_Preview') ||
      tag === 'MJX-ASSISTIVE-MML'
    ) {
      return true;
    }

    try {
      const style = window.getComputedStyle(el);
      if (!style) return false;
      if (style.display === 'none' || style.visibility === 'hidden') return true;
      // Visually hidden screen-reader-only spans (e.g., 1px clip rect)
      if (
        (style.position === 'absolute' || style.position === 'fixed') &&
        (style.width === '1px' && style.height === '1px') &&
        style.overflow === 'hidden'
      ) {
        return true;
      }
    } catch (_) {
      // Ignore
    }
    return false;
  }

  function peekNextText(node) {
    let cur = node;
    while (cur) {
      if (cur.nextSibling) {
        const txt = cur.nextSibling.textContent || '';
        if (txt) return txt.slice(0, 12);
      }
      cur = cur.parentElement;
      if (!cur || BLOCK_TAGS.has(cur.tagName)) break;
    }
    return '';
  }

  /**
   * Extract clean { plain, html, hasSpecial } from a DOM Selection.
   */
  function extractCleanSelection(selection) {
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return null;
    }

    let totalPlain = '';
    let totalHtml = '';
    let hasSpecial = false;

    for (let rIdx = 0; rIdx < selection.rangeCount; rIdx++) {
      const origRange = selection.getRangeAt(rIdx);
      if (origRange.collapsed) continue;

      const range = origRange.cloneRange();

      // Expand range boundaries if selection starts/ends inside an atomic math widget
      const startMath = findOutermostMathWidget(range.startContainer);
      if (startMath) {
        try { range.setStartBefore(startMath); } catch (_) {}
      }
      const endMath = findOutermostMathWidget(range.endContainer);
      if (endMath) {
        try { range.setEndAfter(endMath); } catch (_) {}
      }

      // Check if the entire range sits inside an enclosing <sup> or <sub>
      let enclosingScript = null;
      let ancestor =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      while (ancestor && ancestor !== document.body) {
        const role = getScriptRole(ancestor);
        if (role) {
          enclosingScript = role;
          break;
        }
        ancestor = ancestor.parentElement;
      }

      let rangePlain = '';
      let rangeHtml = '';
      let needBlockBreak = false;

      function appendSegment(p, h) {
        if (!p && !h) return;
        if (needBlockBreak && rangePlain && !rangePlain.endsWith('\n')) {
          rangePlain += '\n';
          rangeHtml += '<br>';
        }
        needBlockBreak = false;
        rangePlain += p;
        rangeHtml += h;
      }

      function isWhitespacePreserved(el) {
        if (!el) return false;
        try {
          const ws = window.getComputedStyle(el).whiteSpace;
          return ws === 'pre' || ws === 'pre-wrap' || ws === 'break-spaces';
        } catch (_) {
          return false;
        }
      }

      function walkNode(node, insideScript) {
        if (!node) return;
        try {
          if (!range.intersectsNode(node)) return;
        } catch (_) {
          return;
        }

        if (node.nodeType === Node.TEXT_NODE) {
          const textVal = node.nodeValue || '';
          const start = node === range.startContainer ? range.startOffset : 0;
          const end = node === range.endContainer ? range.endOffset : textVal.length;
          let slice = textVal.slice(start, end);
          if (!slice) return;

          const preserveWs = isWhitespacePreserved(node.parentElement);
          if (!preserveWs) {
            // Collapse HTML source newlines/indentation into single spaces
            slice = slice.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
            // Avoid leading whitespace right after a block break or at start
            if ((!rangePlain || rangePlain.endsWith('\n') || needBlockBreak) && slice === ' ') {
              return;
            }
          }

          const cleaned = Converter.cleanPlainText(slice, settings);
          if (cleaned.changed) {
            hasSpecial = true;
          }
          appendSegment(cleaned.plain, cleaned.html);
          return;
        }

        if (node.nodeType !== Node.ELEMENT_NODE) return;

        // 1. Atomic math widgets first (before hidden/aria checks because .katex-html is aria-hidden)
        const mathRes = extractMathWidget(node);
        if (mathRes !== null) {
          hasSpecial = true;
          appendSegment(mathRes.plain, mathRes.html);
          return;
        }

        // 2. Skip invisible/assistive nodes
        if (isElementHidden(node)) return;

        const tag = node.tagName.toUpperCase();

        if (tag === 'BR') {
          rangePlain += '\n';
          rangeHtml += '<br>';
          needBlockBreak = false;
          return;
        }

        // 3. Superscript / Subscript elements (HTML <sup>/<sub> or CSS vertical-align)
        const scriptRole = !insideScript ? getScriptRole(node) : null;
        if (scriptRole) {
          const inner = collectSubtree(node);
          if (inner.plain.trim()) {
            hasSpecial = true;
            if (
              scriptRole === 'sup' &&
              settings.fixDegree &&
              Converter.isSupDegreeAfterNumber(rangePlain, inner.plain, peekNextText(node))
            ) {
              // Remove any trailing space between number and degree symbol
              rangePlain = rangePlain.replace(/(\d)\s+$/, '$1');
              rangeHtml = rangeHtml.replace(/(\d)\s+$/, '$1');
              appendSegment('°', '°');
            } else {
              const formatted = Converter.formatScript(
                inner.plain,
                inner.html,
                scriptRole,
                settings
              );
              appendSegment(formatted.plain, formatted.html);
            }
          }
          return;
        }

        const isBlock = BLOCK_TAGS.has(tag);
        if (isBlock && rangePlain && !rangePlain.endsWith('\n')) {
          needBlockBreak = true;
        }

        // Preserve basic inline emphasis tags in rich HTML
        let openTag = '';
        let closeTag = '';
        if (tag === 'STRONG' || tag === 'B') {
          openTag = '<strong>';
          closeTag = '</strong>';
        } else if (tag === 'EM' || tag === 'I') {
          openTag = '<em>';
          closeTag = '</em>';
        } else if (tag === 'U') {
          openTag = '<u>';
          closeTag = '</u>';
        } else if (tag === 'CODE') {
          openTag = '<code>';
          closeTag = '</code>';
        }

        if (openTag) {
          const prevLen = rangeHtml.length;
          if (needBlockBreak && rangePlain && !rangePlain.endsWith('\n')) {
            rangePlain += '\n';
            rangeHtml += '<br>';
            needBlockBreak = false;
          }
          rangeHtml += openTag;
          for (const child of node.childNodes) {
            walkNode(child, insideScript);
          }
          if (rangeHtml.length === prevLen + openTag.length) {
            rangeHtml = rangeHtml.slice(0, prevLen);
          } else {
            rangeHtml += closeTag;
          }
        } else {
          for (const child of node.childNodes) {
            walkNode(child, insideScript);
          }
        }

        if (tag === 'TD' || tag === 'TH') {
          if (node.nextElementSibling && range.intersectsNode(node.nextElementSibling)) {
            rangePlain += '\t';
            rangeHtml += '\t';
          }
        }

        if (isBlock && rangePlain && !rangePlain.endsWith('\n')) {
          needBlockBreak = true;
        }
      }

      // Helper to collect text/html inside a <sup> or <sub> respecting the active range
      function collectSubtree(el) {
        const savedPlain = rangePlain;
        const savedHtml = rangeHtml;
        const savedBreak = needBlockBreak;
        rangePlain = '';
        rangeHtml = '';
        needBlockBreak = false;

        for (const child of el.childNodes) {
          walkNode(child, true);
        }

        const result = { plain: rangePlain, html: rangeHtml };
        rangePlain = savedPlain;
        rangeHtml = savedHtml;
        needBlockBreak = savedBreak;
        return result;
      }

      walkNode(range.commonAncestorContainer, Boolean(enclosingScript));

      if (enclosingScript && rangePlain.trim()) {
        hasSpecial = true;
        const formatted = Converter.formatScript(rangePlain, rangeHtml, enclosingScript, settings);
        rangePlain = formatted.plain;
        rangeHtml = formatted.html;
      }

      // Final degree spacing polish across boundary (e.g. math widget 25^\circ + text node "C")
      if (settings.fixDegree) {
        rangePlain = rangePlain.replace(/(\d)\s+°/g, '$1°').replace(/°\s+([CFK])\b/g, '°$1');
        rangeHtml = rangeHtml.replace(/(\d)\s+°/g, '$1°').replace(/°\s+([CFK])\b/g, '°$1');
      }

      if (rIdx > 0 && totalPlain && rangePlain) {
        totalPlain += '\n';
        totalHtml += '<br>';
      }
      totalPlain += rangePlain;
      totalHtml += rangeHtml;
    }

    // Clean up redundant leading/trailing spaces on lines
    totalPlain = totalPlain.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    totalHtml = totalHtml.replace(/(<br>){3,}/g, '<br><br>').trim();

    return {
      plain: totalPlain,
      html: `<span>${totalHtml}</span>`,
      hasSpecial
    };
  }

  /**
   * Show a sleek, non-intrusive toast in Shadow DOM so page CSS never interferes.
   */
  let toastTimer = null;
  function showToast(previewText) {
    if (!settings.showToast || !document.body) return;

    let host = document.getElementById('clean-math-copy-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'clean-math-copy-toast-host';
      host.style.cssText =
        'position:fixed;bottom:20px;right:20px;z-index:2147483647;pointer-events:none;';
      document.body.appendChild(host);
    }

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const snippet =
      previewText.length > 42 ? previewText.slice(0, 42) + '…' : previewText;

    shadow.innerHTML = `
      <style>
        .toast {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif;
          background: rgba(17, 24, 39, 0.92);
          color: #f9fafb;
          padding: 9px 14px;
          border-radius: 10px;
          font-size: 13px;
          line-height: 1.4;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
          border: 1px solid rgba(255, 255, 255, 0.12);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          gap: 8px;
          max-width: 340px;
          animation: cmcFadeIn 0.18s ease-out;
        }
        .badge {
          background: #10b981;
          color: #fff;
          font-weight: 600;
          font-size: 11px;
          padding: 2px 6px;
          border-radius: 6px;
          flex-shrink: 0;
        }
        .text {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        @keyframes cmcFadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      </style>
      <div class="toast">
        <span class="badge">已淨化</span>
        <span class="text"></span>
      </div>
    `;
    const textEl = shadow.querySelector('.text');
    if (textEl) textEl.textContent = snippet;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (host && host.parentNode) {
        host.parentNode.removeChild(host);
      }
    }, 2200);
  }

  /**
   * Main capture-phase copy interceptor.
   */
  function handleCopy(event) {
    if (!settings.enabled) return;
    if (!event.clipboardData) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    // Do not hijack native copy inside inputs, textareas, or code editors
    if (
      isInsideEditableOrEditor(event.target) ||
      isInsideEditableOrEditor(selection.anchorNode)
    ) {
      return;
    }

    const extracted = extractCleanSelection(selection);
    if (!extracted || !extracted.hasSpecial || !extracted.plain) {
      return;
    }

    event.clipboardData.setData('text/plain', extracted.plain);
    event.clipboardData.setData('text/html', extracted.html);
    event.preventDefault();
    event.stopImmediatePropagation();

    showToast(extracted.plain);
  }

  // Register on window in capture phase so we run BEFORE site copy-tex handlers
  // that would otherwise overwrite the clipboard with messy [$T_g$] strings.
  window.addEventListener('copy', handleCopy, true);

  /**
   * Manual copy triggered from right-click context menu.
   */
  async function performManualCleanCopy() {
    const active = document.activeElement;
    let extracted = null;

    if (
      active &&
      (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
      typeof active.selectionStart === 'number'
    ) {
      const selected = active.value.slice(active.selectionStart, active.selectionEnd);
      if (selected) {
        const cleaned = Converter.cleanPlainText(selected, settings);
        extracted = {
          plain: cleaned.plain,
          html: `<span>${cleaned.html}</span>`,
          hasSpecial: true
        };
      }
    } else {
      const selection = window.getSelection();
      extracted = extractCleanSelection(selection);
      if ((!extracted || !extracted.plain) && selection && selection.toString()) {
        const cleaned = Converter.cleanPlainText(selection.toString(), settings);
        extracted = {
          plain: cleaned.plain,
          html: `<span>${cleaned.html}</span>`,
          hasSpecial: true
        };
      }
    }

    if (!extracted || !extracted.plain) return;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const item = new ClipboardItem({
          'text/plain': new Blob([extracted.plain], { type: 'text/plain' }),
          'text/html': new Blob([extracted.html], { type: 'text/html' })
        });
        await navigator.clipboard.write([item]);
        showToast(extracted.plain);
        return;
      }
    } catch (_) {
      // Fallback below
    }

    try {
      await navigator.clipboard.writeText(extracted.plain);
      showToast(extracted.plain);
    } catch (_) {
      // Last-resort hidden textarea fallback
      const ta = document.createElement('textarea');
      ta.value = extracted.plain;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(extracted.plain);
    }
  }

  /**
   * Extract clean MathML XML from selected formula so pasting into Microsoft Word
   * turns into a native editable Word Equation (preserving stacked integral limits & fractions).
   */
  function extractCleanWordMathML(selection) {
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    let mathEl = null;

    const startWidget = findOutermostMathWidget(range.startContainer);
    const endWidget = findOutermostMathWidget(range.endContainer);
    const candidate = startWidget || endWidget;
    if (candidate) {
      mathEl = candidate.tagName.toUpperCase() === 'MATH' ? candidate : candidate.querySelector('math');
    }

    if (!mathEl) {
      const ancestor =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      if (ancestor && ancestor.querySelectorAll) {
        const allMaths = ancestor.querySelectorAll('math');
        for (const m of allMaths) {
          try {
            if (range.intersectsNode(m) || (m.parentElement && range.intersectsNode(m.parentElement))) {
              mathEl = m;
              break;
            }
          } catch (_) {}
        }
      }
    }

    if (!mathEl) return null;

    const clone = mathEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/1998/Math/MathML');
    clone.querySelectorAll('annotation, annotation-xml').forEach((n) => n.remove());

    // Unwrap <semantics> so Word sees pure Presentation MathML directly under <math>
    clone.querySelectorAll('semantics').forEach((sem) => {
      const parent = sem.parentNode;
      if (!parent) return;
      while (sem.firstChild) {
        parent.insertBefore(sem.firstChild, sem);
      }
      parent.removeChild(sem);
    });

    return new XMLSerializer().serializeToString(clone);
  }

  async function performWordMathMLCopy() {
    const selection = window.getSelection();
    const mathml = extractCleanWordMathML(selection);
    if (!mathml) {
      // Fallback to regular clean copy if selection is not a MathML formula
      await performManualCleanCopy();
      return;
    }

    try {
      await navigator.clipboard.writeText(mathml);
      showToast('已複製 Word 原生公式 (MathML)，直接貼上 Word 即可');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = mathml;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast('已複製 Word 原生公式 (MathML)，直接貼上 Word 即可');
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === 'CLEAN_COPY_NOW') {
        performManualCleanCopy().then(() => sendResponse({ ok: true }));
        return true;
      }
      if (msg && msg.type === 'COPY_WORD_MATHML') {
        performWordMathMLCopy().then(() => sendResponse({ ok: true }));
        return true;
      }
    });
  }
})();
