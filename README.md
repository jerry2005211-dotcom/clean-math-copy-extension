# 乾淨複製 - 上下標與公式助手（Chrome 擴充功能）

在瀏覽網頁（維基百科、AI 對話、論文網站、教材或部落格）時，直接用 `Ctrl+C` 複製含有**下標小字**（如 $T_g$、$\phi_A$、$\text{H}_2\text{O}$）、**平方／次方**（如 $\text{m}^2$、$10^{-3}$）、**度數符號**（如 $25^\circ\text{C}$、$90^\circ$）或**積分／數學公式**的文字，自動輸出乾淨的文字與排版，不再出現 `[$T_g$]`、`{\displaystyle ...}` 等混亂符號。

## 主要功能

- **同時輸出兩種最佳剪貼簿格式**：
  - **純文字**（貼到 LINE、記事本、聊天框、搜尋欄）：自動轉為乾淨的 Unicode 上下標與符號，例如 `m²`、`cm³`、`25°C`、`H₂O`、`10⁻³`、`SO₄²⁻`、`φᴀ`、`Cᴘ`、`Cᴠ`、`∫[0→P]`、`α`、`Δ`。
  - **富文本 HTML**（貼到 Word、Google 文件、PowerPoint、Notion、Gmail）：保留原生 `<sub>` / `<sup>` 與垂直堆疊積分上下限排版，連 Unicode 沒有下標字元的字母（如 `T` + 下標 `g`）都能保留真正小字。
- **Word 原生公式支援（MathML）**：選取網頁上的複雜公式後，按右鍵點選 **「複製為 Word 原生公式」**，貼上 Microsoft Word 即可自動轉為 100% 原生可編輯方程式（保留完整垂直分數與上下積分限）。
- **廣泛支援常見網頁數學引擎**：KaTeX、MathJax v2/v3、維基百科（MediaWiki MathML）、Gemini / ChatGPT 公式節點、`<sup>` / `<sub>`、CSS `vertical-align: super/sub`，以及文字內嵌的 `[$...$]`、`$...$`、`$$...$$`、`\( ... \)`。
- **智慧防誤判**：不會破壞一般金額（如 `$50 到 $100`），也不會干擾程式碼編輯器與輸入框內的正常複製。
- **彈出視窗設定與即時測試箱**：點選工具列圖示可自由切換純文字下標風格、積分上下限格式（`∫[0→P]` 或 `∫₀ᴾ`）、度數修正，或直接貼上雜亂公式即時轉換並複製。

## 安裝方式（Chrome / Edge）

### 方法一：直接下載 Release 壓縮檔（最簡單，推薦）
1. 前往 [Releases 頁面](https://github.com/jerry2005211-dotcom/clean-math-copy-extension/releases/latest) 下載最新版的 `clean-math-copy-extension-v*.zip` 並解壓縮。
2. 在瀏覽器網址列輸入 `chrome://extensions/`（Edge 請輸入 `edge://extensions/`）。
3. 開啟右上角的 **「開發人員模式」**。
4. 點擊左上角的 **「載入未封裝項目」**，選擇解壓縮出來的資料夾即可完成安裝！

### 方法二：從原始碼安裝
1. 執行 `git clone https://github.com/jerry2005211-dotcom/clean-math-copy-extension.git`。
2. 同上開啟 `chrome://extensions/` → 開啟「開發人員模式」→「載入未封裝項目」選擇本專案資料夾。
3. 可直接用瀏覽器開啟 `tests/test-page.html` 立即測試複製貼上效果。

## 開發與測試

本專案為純原生 JavaScript（Manifest V3），無需打包建置；可使用 Node.js 執行轉換引擎單元測試：

```bash
node tests/converter.test.js
```
