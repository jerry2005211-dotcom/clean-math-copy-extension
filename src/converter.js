/**
 * Clean Math Copy - Core Conversion Engine
 * Converts HTML sup/sub, MathML, KaTeX, MathJax, Wikipedia math, and LaTeX strings
 * (such as [$T_g$], $m^2$, 25^\circ C) into clean plain text and semantic rich HTML.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CleanMathConverter = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    htmlMode: 'semantic', // 'semantic' (Word/Docs keep real <sup>/<sub>) | 'unicode' (pure unicode)
    subFallback: 'plain', // 'plain' (Tg) | 'underscore' (T_g)
    limitStyle: 'arrow',  // 'arrow' (∫[0→P], never shifts) | 'script' (∫₀ᴾ)
    fixDegree: true,      // Convert 25<sup>o</sup>C, 25^\circ C -> 25°C
    showToast: true
  };

  // Unicode superscript mapping (widely supported across Windows/macOS/Linux system fonts)
  const SUPERSCRIPT_MAP = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    'a': 'ᵃ', 'b': 'ᵇ', 'c': 'ᶜ', 'd': 'ᵈ', 'e': 'ᵉ', 'f': 'ᶠ',
    'g': 'ᵍ', 'h': 'ʰ', 'i': 'ⁱ', 'j': 'ʲ', 'k': 'ᵏ', 'l': 'ˡ',
    'm': 'ᵐ', 'n': 'ⁿ', 'o': 'ᵒ', 'p': 'ᵖ', 'r': 'ʳ', 's': 'ˢ',
    't': 'ᵗ', 'u': 'ᵘ', 'v': 'ᵛ', 'w': 'ʷ', 'x': 'ˣ', 'y': 'ʸ', 'z': 'ᶻ',
    'A': 'ᴬ', 'B': 'ᴮ', 'D': 'ᴰ', 'E': 'ᴱ', 'G': 'ᴳ', 'H': 'ᴴ',
    'I': 'ᴵ', 'J': 'ᴶ', 'K': 'ᴷ', 'L': 'ᴸ', 'M': 'ᴹ', 'N': 'ᴺ',
    'O': 'ᴼ', 'P': 'ᴾ', 'R': 'ᴿ', 'T': 'ᵀ', 'U': 'ᵁ', 'V': 'ⱽ', 'W': 'ᵂ',
    'β': 'ᵝ', 'γ': 'ᵞ', 'δ': 'ᵟ', 'ε': 'ᵋ', 'θ': 'ᶿ', 'ι': 'ᶥ',
    'φ': 'ᵠ', 'χ': 'ᵡ', '∘': '°', '°': '°', '′': '′', '″': '″', '*': '⁎', ' ': ' '
  };

  // Unicode subscript mapping (true subscripts + small capitals for uppercase A-Z)
  const SUBSCRIPT_MAP = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
    'a': 'ₐ', 'e': 'ₑ', 'h': 'ₕ', 'i': 'ᵢ', 'j': 'ⱼ', 'k': 'ₖ',
    'l': 'ₗ', 'm': 'ₘ', 'n': 'ₙ', 'o': 'ₒ', 'p': 'ₚ', 'r': 'ᵣ',
    's': 'ₛ', 't': 'ₜ', 'u': 'ᵤ', 'v': 'ᵥ', 'x': 'ₓ',
    // Uppercase A-Z mapped to Unicode Small Capitals (verified supported in Windows Segoe UI)
    'A': 'ᴀ', 'B': 'ʙ', 'C': 'ᴄ', 'D': 'ᴅ', 'E': 'ᴇ', 'F': 'ꜰ',
    'G': 'ɢ', 'H': 'ʜ', 'I': 'ɪ', 'J': 'ᴊ', 'K': 'ᴋ', 'L': 'ʟ',
    'M': 'ᴍ', 'N': 'ɴ', 'O': 'ᴏ', 'P': 'ᴘ', 'Q': 'ꞯ', 'R': 'ʀ',
    'S': 'ꜱ', 'T': 'ᴛ', 'U': 'ᴜ', 'V': 'ᴠ', 'W': 'ᴡ', 'X': 'ₓ',
    'Y': 'ʏ', 'Z': 'ᴢ',
    'β': 'ᵦ', 'γ': 'ᵧ', 'ρ': 'ᵨ', 'φ': 'ᵩ', 'χ': 'ᵪ', ' ': ' '
  };

  const BIG_OPERATORS = new Set(['∫', '∬', '∭', '∮', '∑', '∏', '∐']);

  // LaTeX symbol commands -> Unicode
  const LATEX_SYMBOLS = {
    // Lowercase Greek
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ',
    rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
    phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    // Uppercase Greek
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ',
    Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    // Degree, prime, units
    circ: '∘', degree: '°', deg: '°', textdegree: '°',
    prime: '′', dprime: '″', AA: 'Å', angstrom: 'Å',
    hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', wp: '℘',
    // Operators & relations
    times: '×', cdot: '·', cdotp: '·', div: '÷', pm: '±', mp: '∓',
    ast: '∗', star: '★', bullet: '•', dagger: '†', ddagger: '‡',
    oplus: '⊕', otimes: '⊗', ominus: '⊖', odot: '⊙',
    le: '≤', leq: '≤', leqq: '≦', ge: '≥', geq: '≥', geqq: '≧',
    ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅',
    propto: '∝', ll: '≪', gg: '≫', prec: '≺', succ: '≻',
    infty: '∞', partial: '∂', nabla: '∇',
    sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮',
    // Arrows
    to: '→', rightarrow: '→', longrightarrow: '⟶', mapsto: '↦',
    leftarrow: '←', longleftarrow: '⟵', leftrightarrow: '↔', longleftrightarrow: '⟷',
    Rightarrow: '⇒', Longrightarrow: '⟹', Leftarrow: '⇐', Longleftarrow: '⟸',
    Leftrightarrow: '⇔', Longleftrightarrow: '⟺', iff: '⇔',
    uparrow: '↑', downarrow: '↓', updownarrow: '↕',
    rightleftharpoons: '⇌', harpoons: '⇌',
    // Set & logic
    in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
    cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅',
    forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', land: '∧', lor: '∨',
    therefore: '∴', because: '∵',
    // Geometry & misc
    angle: '∠', measuredangle: '∡', perp: '⊥', parallel: '∥', triangle: '△',
    ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
    mid: '|', vert: '|', Vert: '‖', langle: '⟨', rangle: '⟩',
    lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
    // Escaped punctuation
    '%': '%', '_': '_', '{': '{', '}': '}', '$': '$', '&': '&', '#': '#',
    ',': ' ', ';': ' ', ':': ' ', '!': '', ' ': ' ',
    quad: ' ', qquad: '  ', enspace: ' ', thinspace: ' ', medspace: ' ', thickspace: ' ',
    // Common functions
    sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc',
    arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan',
    sinh: 'sinh', cosh: 'cosh', tanh: 'tanh',
    log: 'log', ln: 'ln', exp: 'exp', lim: 'lim', sup: 'sup', inf: 'inf',
    max: 'max', min: 'min', arg: 'arg', det: 'det', dim: 'dim', gcd: 'gcd', mod: 'mod', Pr: 'Pr'
  };

  // Ignored layout/style commands that take 0 arguments
  const IGNORED_ZERO_ARG_CMDS = new Set([
    'displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle',
    'left', 'right', 'middle', 'big', 'Big', 'bigg', 'Bigg',
    'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr',
    'limits', 'nolimits', 'rm', 'bf', 'it', 'sf', 'tt', 'cal', 'sl',
    'tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge',
    'notag', 'nonumber', 'allowbreak', 'strut', 'mathstrut'
  ]);

  // Commands whose single brace argument should simply be unwrapped
  const UNWRAP_ONE_ARG_CMDS = new Set([
    'text', 'textrm', 'textbf', 'textit', 'textsf', 'texttt', 'textup', 'textnormal',
    'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'mathcal', 'mathbb', 'mathfrak', 'mathscr',
    'boldsymbol', 'bm', 'pmb', 'operatorname', 'mbox', 'hbox', 'vbox',
    'mathord', 'mathbin', 'mathrel', 'mathopen', 'mathclose', 'mathpunct', 'mathinner', 'mathop',
    'boxed', 'phantom', 'hphantom', 'vphantom', 'smash', 'underline', 'pu', 'si', 'unit'
  ]);

  // Combining accents for single characters
  const ACCENT_CMDS = {
    bar: '\u0304',
    overline: '\u0304',
    hat: '\u0302',
    widehat: '\u0302',
    tilde: '\u0303',
    widetilde: '\u0303',
    vec: '\u20D7',
    dot: '\u0307',
    ddot: '\u0308',
    acute: '\u0301',
    grave: '\u0300',
    check: '\u030C',
    breve: '\u0306'
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mergeSettings(settings) {
    return Object.assign({}, DEFAULT_SETTINGS, settings || {});
  }

  /**
   * Convert a string to Unicode superscript or subscript.
   * Returns { text, fullUnicode } where fullUnicode is true if every character mapped cleanly.
   */
  function toUnicodeScript(str, type, settings) {
    const opts = mergeSettings(settings);
    const cleaned = String(str).trim();
    if (!cleaned) return { text: '', fullUnicode: true };

    // Degree handling for superscripts: ^\circ, ^∘, ^°
    if (type === 'sup' && opts.fixDegree) {
      if (cleaned === '∘' || cleaned === '°' || cleaned === '◦' || cleaned === '˚') {
        return { text: '°', fullUnicode: true, isDegree: true };
      }
      if (/^[∘°◦˚]\s*[CFK]$/.test(cleaned)) {
        return { text: '°' + cleaned.slice(-1), fullUnicode: true, isDegree: true };
      }
    }

    const map = type === 'sup' ? SUPERSCRIPT_MAP : SUBSCRIPT_MAP;
    let out = '';
    let allMapped = true;
    for (const ch of cleaned) {
      if (Object.prototype.hasOwnProperty.call(map, ch)) {
        out += map[ch];
      } else {
        allMapped = false;
        out += ch;
      }
    }

    if (allMapped) {
      return { text: out, fullUnicode: true };
    }

    // Fallback when one or more characters lack a Unicode sup/sub glyph (e.g. subscript 'g' in T_g)
    if (opts.subFallback === 'underscore') {
      const prefix = type === 'sup' ? '^' : '_';
      return { text: prefix + cleaned, fullUnicode: false };
    }
    // 'plain': keep any characters that DID map cleanly (e.g. φ_{A,1} -> φᴀ,₁, T_g -> Tg)
    return { text: out, fullUnicode: false };
  }

  /**
   * Format a paired subscript + superscript (e.g. \int_0^P, \sum_{i=1}^n, SO_4^{2-}).
   */
  function formatSubSupPair(prevPlain, subObj, supObj, settings) {
    const opts = mergeSettings(settings);
    const subPlain = (subObj && subObj.plain ? subObj.plain : '').trim();
    const subHtml = (subObj && subObj.html ? subObj.html : '').trim();
    const supPlain = (supObj && supObj.plain ? supObj.plain : '').trim();
    const supHtml = (supObj && supObj.html ? supObj.html : '').trim();

    const trimmedPrev = (prevPlain || '').trim();
    const lastChar = trimmedPrev ? trimmedPrev.slice(-1) : '';
    const isBigOp = BIG_OPERATORS.has(lastChar);

    if (isBigOp && subPlain && supPlain) {
      const plain =
        opts.limitStyle === 'script'
          ? toUnicodeScript(subPlain, 'sub', opts).text +
            toUnicodeScript(supPlain, 'sup', opts).text
          : `[${subPlain}→${supPlain}]`;

      const html =
        opts.htmlMode === 'unicode'
          ? escapeHtml(plain)
          : `<span style="display:inline-flex;flex-direction:column-reverse;vertical-align:middle;line-height:1;margin:0 2px 0 1px"><sub>${subHtml}</sub><sup>${supHtml}</sup></span>`;

      return { plain, html };
    }

    const fSub = subPlain ? formatScript(subPlain, subHtml, 'sub', opts) : { plain: '', html: '' };
    const fSup = supPlain ? formatScript(supPlain, supHtml, 'sup', opts) : { plain: '', html: '' };
    return {
      plain: fSub.plain + fSup.plain,
      html: fSub.html + fSup.html
    };
  }

  /**
   * Format a script (sup or sub) into both plain text and rich HTML.
   */
  function formatScript(innerPlain, innerHtml, type, settings) {
    const opts = mergeSettings(settings);
    const trimmedPlain = innerPlain.trim();
    if (!trimmedPlain) return { plain: '', html: '' };

    // Degree symbol special case: 25^\circ -> 25° in BOTH plain text and HTML
    if (type === 'sup' && opts.fixDegree) {
      if (trimmedPlain === '∘' || trimmedPlain === '°' || trimmedPlain === '◦' || trimmedPlain === '˚') {
        return { plain: '°', html: '°' };
      }
      if (/^[∘°◦˚]\s*([CFK])$/.test(trimmedPlain)) {
        const unit = trimmedPlain.slice(-1);
        return { plain: '°' + unit, html: '°' + unit };
      }
    }

    const unicodeRes = toUnicodeScript(trimmedPlain, type, opts);
    const tag = type === 'sup' ? 'sup' : 'sub';
    const richHtml = opts.htmlMode === 'unicode'
      ? escapeHtml(unicodeRes.text)
      : `<${tag}>${innerHtml.trim()}</${tag}>`;

    return {
      plain: unicodeRes.text,
      html: richHtml
    };
  }

  /**
   * Chemistry mhchem \ce{...} helper:
   * Turns H2O -> H_2O, Fe^3+ -> Fe^{3+}, SO4^2- -> SO_4^{2-}, -> into \to, <=> into \rightleftharpoons
   */
  function preprocessMhchem(input) {
    let s = input.trim();
    s = s.replace(/<=>/g, ' \\rightleftharpoons ');
    s = s.replace(/->/g, ' \\to ');
    s = s.replace(/<-/g, ' \\leftarrow ');
    // Charge superscripts like ^2- or ^3+ or ^+ or ^-
    s = s.replace(/\^(\d*[+-])/g, '^{$1}');
    // Element subscripts: digits immediately following a letter or closing paren/bracket
    s = s.replace(/([A-Za-z)\]])(\d+)/g, '$1_{$2}');
    return s;
  }

  /**
   * Strip outer math delimiters such as [$...$], $$...$$, $...$, \(...\), \[...\]
   */
  function stripMathDelimiters(str) {
    let s = String(str).trim();
    let changed = true;
    while (changed) {
      changed = false;
      if (s.startsWith('[$') && s.endsWith('$]') && s.length >= 4) {
        s = s.slice(2, -2).trim();
        changed = true;
      } else if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) {
        s = s.slice(2, -2).trim();
        changed = true;
      } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length >= 4) {
        s = s.slice(2, -2).trim();
        changed = true;
      } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length >= 4) {
        s = s.slice(2, -2).trim();
        changed = true;
      } else if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) {
        s = s.slice(1, -1).trim();
        changed = true;
      }
    }
    return s;
  }

  /**
   * Recursive-descent LaTeX parser producing { plain, html }.
   */
  function parseLatex(latexInput, settings) {
    const opts = mergeSettings(settings);
    const src = stripMathDelimiters(latexInput);
    let pos = 0;

    function peek() {
      return src[pos];
    }

    function skipWhitespace() {
      while (pos < src.length && /\s/.test(src[pos])) pos++;
    }

    function readBracedRaw() {
      skipWhitespace();
      if (src[pos] !== '{') return '';
      pos++; // skip '{'
      let depth = 1;
      const start = pos;
      while (pos < src.length && depth > 0) {
        if (src[pos] === '\\') {
          pos += 2;
          continue;
        }
        if (src[pos] === '{') depth++;
        else if (src[pos] === '}') depth--;
        if (depth > 0) pos++;
      }
      const content = src.slice(start, pos);
      if (src[pos] === '}') pos++;
      return content;
    }

    function readBracketRaw() {
      skipWhitespace();
      if (src[pos] !== '[') return null;
      pos++;
      let depth = 1;
      const start = pos;
      while (pos < src.length && depth > 0) {
        if (src[pos] === '\\') {
          pos += 2;
          continue;
        }
        if (src[pos] === '[') depth++;
        else if (src[pos] === ']') depth--;
        if (depth > 0) pos++;
      }
      const content = src.slice(start, pos);
      if (src[pos] === ']') pos++;
      return content;
    }

    function parseGroup() {
      skipWhitespace();
      if (src[pos] === '{') {
        pos++; // consume '{'
        const res = parseSequence('}');
        if (src[pos] === '}') pos++;
        return res;
      }
      return parseAtom();
    }

    function readCommandName() {
      pos++; // skip '\'
      if (pos >= src.length) return '';
      if (!/[A-Za-z]/.test(src[pos])) {
        return src[pos++];
      }
      const start = pos;
      while (pos < src.length && /[A-Za-z]/.test(src[pos])) pos++;
      return src.slice(start, pos);
    }

    function parseAtom() {
      if (pos >= src.length) return { plain: '', html: '' };
      const ch = src[pos];

      if (ch === '{') {
        pos++;
        const inner = parseSequence('}');
        if (src[pos] === '}') pos++;
        return inner;
      }

      if (ch === '\\') {
        const cmd = readCommandName();
        if (!cmd) return { plain: '', html: '' };

        if (cmd === '\\') {
          return { plain: '\n', html: '<br>' };
        }

        if (IGNORED_ZERO_ARG_CMDS.has(cmd)) {
          // \left( or \right) leaves the delimiter next in stream; \left. / \right. hides dot
          if ((cmd === 'left' || cmd === 'right' || cmd === 'middle') && src[pos] === '.') {
            pos++;
          }
          return { plain: '', html: '' };
        }

        if (cmd === 'ce') {
          const raw = readBracedRaw();
          return parseLatex(preprocessMhchem(raw), opts);
        }

        if (cmd === 'color' || cmd === 'textcolor') {
          readBracedRaw(); // color name
          if (cmd === 'textcolor') {
            return parseGroup();
          }
          return { plain: '', html: '' };
        }

        if (cmd === 'href') {
          readBracedRaw(); // url
          return parseGroup();
        }

    if (cmd === 'text' || cmd === 'textrm' || cmd === 'textbf' || cmd === 'textit' || cmd === 'mbox' || cmd === 'hbox') {
          const rawText = readBracedRaw();
          return { plain: rawText, html: escapeHtml(rawText) };
        }

        if (UNWRAP_ONE_ARG_CMDS.has(cmd)) {
          return parseGroup();
        }

        if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
          const num = parseGroup();
          const den = parseGroup();
          const needsNumParens = /[+\-−\s]/.test(num.plain.trim()) && num.plain.trim().length > 2;
          const needsDenParens = /[+\-−\s/]/.test(den.plain.trim()) && den.plain.trim().length > 2;
          const nP = needsNumParens ? `(${num.plain.trim()})` : num.plain.trim();
          const dP = needsDenParens ? `(${den.plain.trim()})` : den.plain.trim();
          const nH = needsNumParens ? `(${num.html.trim()})` : num.html.trim();
          const dH = needsDenParens ? `(${den.html.trim()})` : den.html.trim();
          return { plain: `${nP}/${dP}`, html: `${nH}/${dH}` };
        }

        if (cmd === 'sqrt') {
          const optRoot = readBracketRaw();
          const body = parseGroup();
          const bodyPlain = body.plain.trim();
          const bodyHtml = body.html.trim();
          const needsParens = bodyPlain.length > 1 && /[+\-−\s]/.test(bodyPlain);
          const wrappedPlain = needsParens ? `(${bodyPlain})` : bodyPlain;
          const wrappedHtml = needsParens ? `(${bodyHtml})` : bodyHtml;
          if (optRoot) {
            const rParsed = parseLatex(optRoot, opts);
            if (rParsed.plain.trim() === '3') {
              return { plain: `∛${wrappedPlain}`, html: `∛${wrappedHtml}` };
            }
            if (rParsed.plain.trim() === '4') {
              return { plain: `∜${wrappedPlain}`, html: `∜${wrappedHtml}` };
            }
            const supR = formatScript(rParsed.plain, rParsed.html, 'sup', opts);
            return {
              plain: `${supR.plain}√${wrappedPlain}`,
              html: `${supR.html}√${wrappedHtml}`
            };
          }
          return { plain: `√${wrappedPlain}`, html: `√${wrappedHtml}` };
        }

        if (Object.prototype.hasOwnProperty.call(ACCENT_CMDS, cmd)) {
          const body = parseGroup();
          const comb = ACCENT_CMDS[cmd];
          const p = body.plain.trim();
          if (p.length === 1) {
            return { plain: p + comb, html: escapeHtml(p + comb) };
          }
          return body;
        }

        if (cmd === 'overset' || cmd === 'underset') {
          const secondary = parseGroup();
          const main = parseGroup();
          return {
            plain: `${main.plain}${secondary.plain ? '(' + secondary.plain + ')' : ''}`,
            html: `${main.html}${secondary.html ? '(' + secondary.html + ')' : ''}`
          };
        }

        if (cmd === 'begin' || cmd === 'end') {
          readBracedRaw();
          return { plain: '', html: '' };
        }

        if (cmd === 'not') {
          const next = parseAtom();
          const negMap = { '=': '≠', '∈': '∉', '⊂': '⊄', '≡': '≢', '<': '≮', '>': '≯' };
          const mapped = negMap[next.plain.trim()];
          if (mapped) return { plain: mapped, html: escapeHtml(mapped) };
          return { plain: '¬' + next.plain, html: '¬' + next.html };
        }

        if (Object.prototype.hasOwnProperty.call(LATEX_SYMBOLS, cmd)) {
          const sym = LATEX_SYMBOLS[cmd];
          return { plain: sym, html: escapeHtml(sym) };
        }

        // Unknown command: if it has a braced argument, unwrap gracefully; otherwise drop backslash
        return { plain: cmd, html: escapeHtml(cmd) };
      }

      // Regular character
      pos++;
      if (ch === '~') {
        return { plain: ' ', html: ' ' };
      }
      if (ch === '&') {
        return { plain: ' ', html: ' ' };
      }
      return { plain: ch, html: escapeHtml(ch) };
    }

    function parseSequence(stopChar, isRoot) {
      let plainParts = [];
      let htmlParts = [];

      while (pos < src.length) {
        if (stopChar && src[pos] === stopChar) break;

        if (/\s/.test(src[pos])) {
          pos++;
          // Preserve single space between meaningful tokens, avoid clutter around scripts
          const prevPlain = plainParts.length ? plainParts[plainParts.length - 1] : '';
          const nextCh = src[pos];
          if (
            prevPlain &&
            !/[\s(\[{]$/.test(prevPlain) &&
            nextCh &&
            nextCh !== '^' &&
            nextCh !== '_' &&
            nextCh !== stopChar &&
            nextCh !== ')' &&
            nextCh !== ']' &&
            nextCh !== '}'
          ) {
            plainParts.push(' ');
            htmlParts.push(' ');
          }
          continue;
        }

        // Handle superscript / subscript (pairing consecutive _ and ^ on the same base atom)
        if (src[pos] === '^' || src[pos] === '_') {
          // Remove trailing space before script
          while (plainParts.length && plainParts[plainParts.length - 1] === ' ') {
            plainParts.pop();
            htmlParts.pop();
          }

          let subObj = null;
          let supObj = null;
          while (pos < src.length && (src[pos] === '^' || src[pos] === '_')) {
            const kind = src[pos];
            pos++;
            const arg = parseGroup();
            if (kind === '_') subObj = arg;
            else supObj = arg;
            // Peek ahead skipping whitespace if the complementary script immediately follows
            const savedPos = pos;
            skipWhitespace();
            const nextCh = src[pos];
            if (!((nextCh === '^' && !supObj) || (nextCh === '_' && !subObj))) {
              pos = savedPos;
              break;
            }
          }

          const prevToken = plainParts.length ? plainParts[plainParts.length - 1] : '';
          if (subObj && supObj) {
            const paired = formatSubSupPair(prevToken, subObj, supObj, opts);
            plainParts.push(paired.plain);
            htmlParts.push(paired.html);
          } else if (subObj) {
            const formatted = formatScript(subObj.plain, subObj.html, 'sub', opts);
            plainParts.push(formatted.plain);
            htmlParts.push(formatted.html);
          } else if (supObj) {
            const formatted = formatScript(supObj.plain, supObj.html, 'sup', opts);
            plainParts.push(formatted.plain);
            htmlParts.push(formatted.html);
          }
          continue;
        }

        const atom = parseAtom();
        if (atom.plain || atom.html) {
          plainParts.push(atom.plain);
          htmlParts.push(atom.html);
        }
      }

      let plain = plainParts.join('');
      let html = htmlParts.join('');

      if (isRoot) {
        plain = normalizeMathSpaces(plain, opts);
        html = normalizeMathSpacesHtml(html, opts);
      }

      return { plain, html };
    }

    return parseSequence(null, true);
  }

  function normalizeMathSpaces(str, opts) {
    let s = str.replace(/[ \t]{2,}/g, ' ');
    // Remove space before ° when following a number: "25 °C" -> "25°C"
    if (opts.fixDegree) {
      s = s.replace(/(\d)\s+°/g, '$1°');
      s = s.replace(/°\s+([CFK])\b/g, '°$1');
    }
    // Clean spaces inside parens: "( x )" -> "(x)"
    s = s.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    // Clean space before punctuation
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    // Keep clean single spaces around = + - etc. is fine, trim edges
    return s.trim();
  }

  function normalizeMathSpacesHtml(str, opts) {
    let s = str.replace(/[ \t]{2,}/g, ' ');
    if (opts.fixDegree) {
      s = s.replace(/(\d)\s+°/g, '$1°');
      s = s.replace(/°\s+([CFK])\b/g, '°$1');
    }
    s = s.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    return s.trim();
  }

  /**
   * Convert a native MathML DOM element (<math>, <msup>, <msub>, etc.) to { plain, html }.
   */
  function convertMathML(node, settings) {
    const opts = mergeSettings(settings);
    if (!node) return { plain: '', html: '' };

    // First check if MathML embeds an <annotation encoding="application/x-tex">
    if (node.querySelector) {
      const ann = node.querySelector(
        'annotation[encoding="application/x-tex"], annotation[encoding="application/x-latex"]'
      );
      if (ann && ann.textContent && ann.textContent.trim()) {
        return parseLatex(ann.textContent, opts);
      }
      // Check alttext attribute on <math> (e.g. Wikipedia)
      if (node.tagName && node.tagName.toLowerCase() === 'math') {
        const alt = node.getAttribute('alttext');
        if (alt && alt.trim()) {
          return parseLatex(alt, opts);
        }
      }
    }

    function walk(el) {
      if (!el) return { plain: '', html: '' };
      if (el.nodeType === 3) {
        const t = el.textContent.replace(/\s+/g, ' ');
        return { plain: t, html: escapeHtml(t) };
      }
      if (el.nodeType !== 1) return { plain: '', html: '' };

      const tag = el.tagName.toLowerCase();
      if (tag === 'annotation' || tag === 'annotation-xml') {
        return { plain: '', html: '' };
      }

      const children = Array.from(el.children);

      if (tag === 'msup' && children.length >= 2) {
        const base = walk(children[0]);
        const sup = walk(children[1]);
        const f = formatScript(sup.plain, sup.html, 'sup', opts);
        return { plain: base.plain + f.plain, html: base.html + f.html };
      }

      if (tag === 'msub' && children.length >= 2) {
        const base = walk(children[0]);
        const sub = walk(children[1]);
        const f = formatScript(sub.plain, sub.html, 'sub', opts);
        return { plain: base.plain + f.plain, html: base.html + f.html };
      }

      if ((tag === 'msubsup' || tag === 'munderover') && children.length >= 3) {
        const base = walk(children[0]);
        const sub = walk(children[1]);
        const sup = walk(children[2]);
        const paired = formatSubSupPair(base.plain, sub, sup, opts);
        return {
          plain: base.plain + paired.plain,
          html: base.html + paired.html
        };
      }

      if (tag === 'mfrac' && children.length >= 2) {
        const num = walk(children[0]);
        const den = walk(children[1]);
        return {
          plain: `${num.plain.trim()}/${den.plain.trim()}`,
          html: `${num.html.trim()}/${den.html.trim()}`
        };
      }

      if (tag === 'msqrt') {
        const inner = walkChildren(el);
        const needP = inner.plain.trim().length > 1 && /[+\-−\s]/.test(inner.plain);
        return {
          plain: needP ? `√(${inner.plain.trim()})` : `√${inner.plain.trim()}`,
          html: needP ? `√(${inner.html.trim()})` : `√${inner.html.trim()}`
        };
      }

      if (tag === 'mroot' && children.length >= 2) {
        const base = walk(children[0]);
        const index = walk(children[1]);
        const fIdx = formatScript(index.plain, index.html, 'sup', opts);
        return {
          plain: `${fIdx.plain}√${base.plain.trim()}`,
          html: `${fIdx.html}√${base.html.trim()}`
        };
      }

      if (tag === 'mspace') {
        return { plain: ' ', html: ' ' };
      }

      return walkChildren(el);
    }

    function walkChildren(el) {
      let plain = '';
      let html = '';
      for (const child of el.childNodes) {
        const r = walk(child);
        plain += r.plain;
        html += r.html;
      }
      return { plain, html };
    }

    const res = walk(node);
    return {
      plain: normalizeMathSpaces(res.plain, opts),
      html: normalizeMathSpacesHtml(res.html, opts)
    };
  }

  /**
   * Decide whether an inline `$...$` match looks like LaTeX math (and NOT currency like "$50 and $100").
   */
  function looksLikeInlineMath(expr) {
    const trimmed = expr.trim();
    if (!trimmed) return false;
    // Reject if original had leading/trailing spaces inside single $...$ (usually currency prose)
    if (/^\s|\s$/.test(expr)) return false;
    // Reject obvious currency / numbers with commas like $1,000 or $50.00
    if (/^\d[\d,.]*$/.test(trimmed)) return false;
    // Strong math indicators: _, ^, \, Greek/math unicode, single variable letter, chemical/math expr
    if (/[_^\\=<>±×÷≤≥≈≠∞α-ωΑ-Ω]/.test(trimmed)) return true;
    // Short algebraic variable like $x$, $T$, $n$, $2n+1$, $a+b$
    if (/^[A-Za-z0-9()+\-*/.,\s]{1,16}$/.test(trimmed) && /[A-Za-z]/.test(trimmed)) {
      // Avoid matching normal multi-word English sentences between two dollar signs
      if (/\b[a-z]{4,}\s+[a-z]{3,}\b/i.test(trimmed)) return false;
      return true;
    }
    return false;
  }

  /**
   * Find end index of balanced `{ ... }` block starting at openIndex.
   */
  function findMatchingBrace(str, openIndex) {
    if (str[openIndex] !== '{') return -1;
    let depth = 0;
    for (let i = openIndex; i < str.length; i++) {
      if (str[i] === '\\') {
        i++;
        continue;
      }
      if (str[i] === '{') depth++;
      else if (str[i] === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  /**
   * Clean raw plain text that may contain embedded messy LaTeX markers such as:
   * [$T_g$], $$...$$, \[...\], \(...\), $m^2$, $25^\circ\text{C}$, {\displaystyle T_{g}}
   */
  function cleanPlainText(text, settings) {
    const opts = mergeSettings(settings);
    let changed = false;
    const plain = String(text);

    // Tokenize text into plain segments and LaTeX segments so we build both plain & html cleanly
    const pattern =
      /\[\$([^$\n]+?)\$\]|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\{\\displaystyle\b|\$([^$\n]+?)\$/g;

    let lastIndex = 0;
    let outPlain = '';
    let outHtml = '';
    let match;

    while ((match = pattern.exec(plain)) !== null) {
      const fullMatch = match[0];
      const before = plain.slice(lastIndex, match.index);
      outPlain += before;
      outHtml += escapeHtml(before);

      const bracketDollar = match[1];
      const doubleDollar = match[2];
      const bracketSlash = match[3];
      const parenSlash = match[4];
      const singleDollar = match[5];

      let latexBody = null;
      let matchEnd = match.index + fullMatch.length;

      if (bracketDollar !== undefined) {
        latexBody = bracketDollar;
      } else if (doubleDollar !== undefined) {
        latexBody = doubleDollar;
      } else if (bracketSlash !== undefined) {
        latexBody = bracketSlash;
      } else if (parenSlash !== undefined) {
        latexBody = parenSlash;
      } else if (fullMatch.startsWith('{\\displaystyle')) {
        const closeIdx = findMatchingBrace(plain, match.index);
        if (closeIdx !== -1) {
          latexBody = plain.slice(match.index + 1, closeIdx);
          matchEnd = closeIdx + 1;
          pattern.lastIndex = matchEnd;
        }
      } else if (singleDollar !== undefined && looksLikeInlineMath(singleDollar)) {
        latexBody = singleDollar;
      }

      if (latexBody !== null) {
        const parsed = parseLatex(latexBody, opts);
        outPlain += parsed.plain;
        outHtml += parsed.html;
        changed = true;
      } else {
        outPlain += plain.slice(match.index, matchEnd);
        outHtml += escapeHtml(plain.slice(match.index, matchEnd));
      }

      lastIndex = matchEnd;
    }

    const tail = plain.slice(lastIndex);
    outPlain += tail;
    outHtml += escapeHtml(tail);

    // Fix bare degree sequences like "25^\circ C" even if not wrapped in $
    if (opts.fixDegree && /\^\s*\\?circ|\b\\degree\b/.test(outPlain)) {
      const fixedPlain = outPlain
        .replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°')
        .replace(/\\degree\b/g, '°');
      if (fixedPlain !== outPlain) {
        outPlain = fixedPlain;
        outHtml = outHtml
          .replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°')
          .replace(/\\degree\b/g, '°');
        changed = true;
      }
    }

    // Preserve newlines in HTML
    const html = outHtml.replace(/\r?\n/g, '<br>');

    return {
      plain: outPlain,
      html,
      changed
    };
  }

  /**
   * Check whether a superscript text right after a digit is actually a degree symbol
   * (e.g. 25<sup>o</sup>C, 90<sup>o</sup>, 37<sup>0</sup>C).
   */
  function isSupDegreeAfterNumber(prevText, supText, nextText) {
    const t = supText.trim();
    if (!/^[oO0∘°◦˚]$/.test(t)) return false;
    const prevEndsWithDigit = /\d\s*$/.test(prevText || '');
    if (!prevEndsWithDigit) return false;
    // For '0', only treat as degree if followed by C/F/K (avoid turning 10^0 into 10°)
    if (t === '0') {
      return /^\s*[CFK]\b/.test(nextText || '');
    }
    return true;
  }

  return {
    DEFAULT_SETTINGS,
    SUPERSCRIPT_MAP,
    SUBSCRIPT_MAP,
    LATEX_SYMBOLS,
    toUnicodeScript,
    formatScript,
    formatSubSupPair,
    stripMathDelimiters,
    parseLatex,
    convertMathML,
    cleanPlainText,
    looksLikeInlineMath,
    isSupDegreeAfterNumber,
    escapeHtml
  };
});
