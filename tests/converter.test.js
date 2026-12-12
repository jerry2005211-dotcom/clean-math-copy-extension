const assert = require('assert');
const C = require('../src/converter.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error('   ', err.message);
    process.exitCode = 1;
  }
}

console.log('Running CleanMathConverter unit tests...');

test('[$T_g$] converts cleanly to Tg (plain) and T<sub>g</sub> (html)', () => {
  const res = C.cleanPlainText('該材料的玻璃轉移溫度 [$T_g$] 約為 70°C');
  assert.strictEqual(res.changed, true);
  assert.strictEqual(res.plain, '該材料的玻璃轉移溫度 Tg 約為 70°C');
  assert.strictEqual(res.html, '該材料的玻璃轉移溫度 T<sub>g</sub> 約為 70°C');
});

test('[$T_g$] with subFallback=underscore converts to T_g (plain) and T<sub>g</sub> (html)', () => {
  const res = C.cleanPlainText('[$T_g$]', { subFallback: 'underscore' });
  assert.strictEqual(res.plain, 'T_g');
  assert.strictEqual(res.html, 'T<sub>g</sub>');
});

test('Superscript squared and powers: m^2, cm^3, 10^{-3}', () => {
  const r1 = C.parseLatex('10\\text{ m}^2');
  assert.strictEqual(r1.plain, '10 m²');
  assert.strictEqual(r1.html, '10 m<sup>2</sup>');

  const r2 = C.parseLatex('2.5 \\times 10^{-3}\\text{ cm}^3');
  assert.strictEqual(r2.plain, '2.5 × 10⁻³ cm³');
  assert.strictEqual(r2.html, '2.5 × 10<sup>-3</sup> cm<sup>3</sup>');
});

test('Degree symbols: 25^\\circ C, 90^{\\circ}, \\degree', () => {
  const r1 = C.parseLatex('25^\\circ\\text{C}');
  assert.strictEqual(r1.plain, '25°C');
  assert.strictEqual(r1.html, '25°C');

  const r2 = C.parseLatex('90^{\\circ}');
  assert.strictEqual(r2.plain, '90°');
  assert.strictEqual(r2.html, '90°');

  const r3 = C.cleanPlainText('溫度上升至 $120^\\circ C$ 以上');
  assert.strictEqual(r3.plain, '溫度上升至 120°C 以上');
  assert.strictEqual(r3.html, '溫度上升至 120°C 以上');
});

test('Subscripts with Unicode letters & digits: H_2O, T_m, T_{max}, SO_4^{2-}', () => {
  const r1 = C.parseLatex('H_2O');
  assert.strictEqual(r1.plain, 'H₂O');
  assert.strictEqual(r1.html, 'H<sub>2</sub>O');

  const r2 = C.parseLatex('T_m');
  assert.strictEqual(r2.plain, 'Tₘ');
  assert.strictEqual(r2.html, 'T<sub>m</sub>');

  const r3 = C.parseLatex('T_{max}');
  assert.strictEqual(r3.plain, 'Tₘₐₓ');
  assert.strictEqual(r3.html, 'T<sub>max</sub>');

  const r4 = C.parseLatex('SO_4^{2-}');
  assert.strictEqual(r4.plain, 'SO₄²⁻');
  assert.strictEqual(r4.html, 'SO<sub>4</sub><sup>2-</sup>');
});

test('Chemistry mhchem \\ce{...}', () => {
  const r1 = C.parseLatex('\\ce{H2SO4 -> 2H+ + SO4^2-}');
  assert.strictEqual(r1.plain, 'H₂SO₄ → 2H+ + SO₄²⁻');
  assert.strictEqual(r1.html, 'H<sub>2</sub>SO<sub>4</sub> → 2H+ + SO<sub>4</sub><sup>2-</sup>');
});

test('Wikipedia {\\displaystyle ...} format', () => {
  const res = C.cleanPlainText('{\\displaystyle E = mc^{2}}');
  assert.strictEqual(res.changed, true);
  assert.strictEqual(res.plain, 'E = mc²');
  assert.strictEqual(res.html, 'E = mc<sup>2</sup>');
});

test('Greek letters, fractions, square roots', () => {
  const r1 = C.parseLatex('\\Delta H = \\frac{1}{2} \\alpha x^2 + \\sqrt{x+1}');
  assert.strictEqual(r1.plain, 'Δ H = 1/2 α x² + √(x+1)');
});

test('Currency amounts are NOT mangled as LaTeX', () => {
  const res = C.cleanPlainText('這件商品從 $50 漲價到 $100，總共花了 $1,200 元。');
  assert.strictEqual(res.changed, false);
  assert.strictEqual(res.plain, '這件商品從 $50 漲價到 $100，總共花了 $1,200 元。');
});

test('HTML <sup>o</sup> degree heuristic after numbers vs letters', () => {
  assert.strictEqual(C.isSupDegreeAfterNumber('25', 'o', 'C'), true);
  assert.strictEqual(C.isSupDegreeAfterNumber('90', 'o', ''), true);
  assert.strictEqual(C.isSupDegreeAfterNumber('37', '0', 'C'), true);
  assert.strictEqual(C.isSupDegreeAfterNumber('10', '0', ' = 1'), false);
  assert.strictEqual(C.isSupDegreeAfterNumber('x', 'o', ''), false);
});

test('Unicode HTML mode outputs pure Unicode in HTML too', () => {
  const res = C.parseLatex('m^2 + H_2O', { htmlMode: 'unicode' });
  assert.strictEqual(res.plain, 'm² + H₂O');
  assert.strictEqual(res.html, 'm² + H₂O');
});

test('Uppercase subscripts use Small Capitals in plain text (φ_A -> φᴀ, C_P -> Cᴘ)', () => {
  const r1 = C.parseLatex('\\ln \\phi_A = \\int_0^P \\frac{z - 1}{P} dP');
  assert.strictEqual(r1.plain, 'ln φᴀ = ∫[0→P] (z - 1)/P dP');
  assert.ok(r1.html.includes('φ<sub>A</sub>'));
  assert.ok(r1.html.includes('flex-direction:column-reverse'));
  assert.ok(r1.html.includes('<sub>0</sub><sup>P</sup>'));

  const r2 = C.parseLatex('C_P - C_V = R');
  assert.strictEqual(r2.plain, 'Cᴘ - Cᴠ = R');
});

test('Integral limits with limitStyle=script preserve compact ∫₀ᴾ', () => {
  const r = C.parseLatex('\\ln \\phi_A = \\int_0^P \\frac{z - 1}{P} dP', { limitStyle: 'script' });
  assert.strictEqual(r.plain, 'ln φᴀ = ∫₀ᴾ (z - 1)/P dP');
});

test('Mixed subscript partial mapping preserves valid subscripts (φ_{A,1})', () => {
  const r = C.parseLatex('\\phi_{A,1}');
  assert.strictEqual(r.plain, 'φᴀ,₁');
  assert.strictEqual(r.html, 'φ<sub>A,1</sub>');
});

console.log(`\nCompleted: ${passed} tests passed.`);
