lucide.createIcons();

const editor = document.getElementById('editor-surface');
const sourceEditor = document.getElementById('source-editor');
const wrapper = document.getElementById('editor-wrapper');
const slashMenu = document.getElementById('slash-menu');
const slashMenuItems = document.getElementById('slash-menu-items');
const floatingToolbar = document.getElementById('floating-toolbar');
const dragHandle = document.getElementById('block-drag-handle');

let currentFontSize = 16;
let currentPattern = 'none';
let isReadOnly = false;
let isSourceMode = false;
let slashActive = false;
let slashQuery = '';
let selectedSlashIndex = 0;
let savedRange = null;
let hoveredBlock = null;
let draggedBlock = null;
let activeRecognition = null;

// Prevent toolbar, floating toolbar & slash menu buttons from stealing focus/selection
['editor-toolbar', 'floating-toolbar', 'slash-menu'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) {
            e.preventDefault();
        }
    });
});

const STORAGE_KEY = 'editor-x-state-v1';
const NEW_PARAGRAPH_PLACEHOLDER = "Wpisz '/' aby otworzyć menu komponentów lub zacznij pisać...";
let saveTimeout = null;

function saveToLocalStorage(immediate = false) {
    const persist = () => {
        try {
            const state = {
                html: isSourceMode ? sourceEditor.value : editor.innerHTML,
                dark: document.documentElement.classList.contains('dark'),
                fontFamily: editor.style.fontFamily || '',
                fontLabel: document.getElementById('current-font-label')?.textContent || 'Inter',
                fontSize: currentFontSize,
                pattern: currentPattern,
                language: document.getElementById('language-selector')?.value || 'pl|ltr',
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (err) {
            // Ignore quota or storage access errors
        }
    };
    clearTimeout(saveTimeout);
    if (immediate) {
        persist();
    } else {
        saveTimeout = setTimeout(persist, 250);
    }
}

function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const state = JSON.parse(raw);
        if (typeof state.html === 'string') {
            editor.innerHTML = state.html;
        }
        if (typeof state.dark === 'boolean') {
            document.documentElement.classList.toggle('dark', state.dark);
            const themeIcon = document.getElementById('theme-icon');
            if (themeIcon) themeIcon.setAttribute('data-lucide', state.dark ? 'sun' : 'moon');
        }
        if (state.fontFamily) {
            editor.style.fontFamily = state.fontFamily;
            const fontLabel = document.getElementById('current-font-label');
            if (fontLabel && state.fontLabel) fontLabel.textContent = state.fontLabel;
        }
        if (typeof state.fontSize === 'number' && state.fontSize >= 12 && state.fontSize <= 28) {
            currentFontSize = state.fontSize;
            editor.style.fontSize = `${currentFontSize}px`;
            const sizeDisplay = document.getElementById('font-size-display');
            if (sizeDisplay) sizeDisplay.textContent = currentFontSize;
        }
        if (typeof state.pattern === 'string') {
            applyEditorPattern(state.pattern, true);
        }
        if (state.language && state.language.includes('|')) {
            const langSelect = document.getElementById('language-selector');
            if (langSelect) langSelect.value = state.language;
            const [lang, dir] = state.language.split('|');
            document.documentElement.lang = lang;
            wrapper.setAttribute('dir', dir);
        }
        lucide.createIcons();
    } catch (err) {
        // Ignore corrupted or inaccessible storage
    }
}

window.addEventListener('beforeunload', () => saveToLocalStorage(true));
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveToLocalStorage(true);
});

// 1. Word & Character Counter + Source Mode Sync
function updateCounts() {
    const text = isSourceMode ? sourceEditor.value.trim() : editor.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    const chars = text.length;
    document.getElementById('word-count').textContent = `${words} ${words === 1 ? 'słowo' : words < 5 && words > 1 ? 'słowa' : 'słów'}`;
    document.getElementById('char-count').textContent = `${chars} znaków`;
    syncEmptyParagraphPlaceholder();
    saveToLocalStorage();
}

loadFromLocalStorage();
editor.addEventListener('input', updateCounts);
editor.addEventListener('change', () => saveToLocalStorage());
sourceEditor.addEventListener('input', () => {
    editor.innerHTML = sourceEditor.value;
    updateCounts();
});
updateCounts();

function formatHtmlSource(html) {
    return html
        .replace(/>\s+</g, '>\n<')
        .replace(/(<\/(?:p|h[1-6]|ul|ol|li|blockquote|pre|table|thead|tbody|tr|div|details|figure|hr)>)/gi, '$1\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function toggleSourceMode() {
    isSourceMode = !isSourceMode;
    const btn = document.getElementById('source-mode-btn');
    btn.classList.toggle('is-active', isSourceMode);

    if (isSourceMode) {
        closeSlashMenu();
        floatingToolbar.classList.add('hidden');
        dragHandle.classList.remove('is-visible');
        sourceEditor.value = formatHtmlSource(editor.innerHTML);
        sourceEditor.readOnly = isReadOnly;
        editor.classList.add('hidden');
        sourceEditor.classList.remove('hidden');
        sourceEditor.focus();
        showToast('Tryb kodu źródłowego (HTML)');
    } else {
        editor.innerHTML = sourceEditor.value || '<p data-placeholder="Wpisz \'/\' aby otworzyć menu komponentów lub zacznij pisać..."></p>';
        sourceEditor.classList.add('hidden');
        editor.classList.remove('hidden');
        editor.focus();
        showToast('Tryb wizualny edytora');
    }
    updateCounts();
}

// 2. Dropdown Management
function toggleDropdown(id) {
    const target = document.getElementById(id);
    const isHidden = target.classList.contains('hidden');
    closeDropdowns();
    if (isHidden) target.classList.remove('hidden');
}

function closeDropdowns() {
    document.querySelectorAll('.dropdown-menu').forEach(el => el.classList.add('hidden'));
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('.dropdown-anchor')) closeDropdowns();
    if (!e.target.closest('#slash-menu')) closeSlashMenu();
});

// 3. Rich Text Commands
function execCmd(command, value = null) {
    if (isReadOnly) return;
    if (isSourceMode) {
        showToast('Przełącz na widok wizualny, aby używać narzędzi formatowania');
        return;
    }
    editor.focus();
    restoreSelection();
    document.execCommand(command, false, value);
    saveSelection();
    updateToolbarStates();
    updateCounts();
}

function applyBlockFormat(tag, label) {
    execCmd('formatBlock', tag);
    document.getElementById('current-block-label').textContent = label;
    closeDropdowns();
}

function applyFontFamily(font, label) {
    editor.style.fontFamily = font;
    document.getElementById('current-font-label').textContent = label;
    closeDropdowns();
    saveToLocalStorage();
}

function changeFontSize(delta) {
    currentFontSize = Math.min(28, Math.max(12, currentFontSize + delta));
    editor.style.fontSize = `${currentFontSize}px`;
    document.getElementById('font-size-display').textContent = currentFontSize;
    saveToLocalStorage();
}

function applyTextColor(color) {
    execCmd('foreColor', color);
    closeDropdowns();
}

function applyHighlightColor(color) {
    execCmd('hiliteColor', color);
    closeDropdowns();
}

function wrapInlineCode() {
    if (isReadOnly || isSourceMode) return;
    editor.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) return;
    const range = sel.getRangeAt(0);
    const text = range.toString() || 'kod';
    const codeEl = document.createElement('code');
    codeEl.textContent = text;
    range.deleteContents();
    range.insertNode(codeEl);
    range.setStartAfter(codeEl);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    saveSelection();
    updateCounts();
}

function updateToolbarStates() {
    document.getElementById('btn-bold').classList.toggle('is-active', document.queryCommandState('bold'));
    document.getElementById('btn-italic').classList.toggle('is-active', document.queryCommandState('italic'));
    document.getElementById('btn-underline').classList.toggle('is-active', document.queryCommandState('underline'));
    document.getElementById('btn-strike').classList.toggle('is-active', document.queryCommandState('strikeThrough'));
}

document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
    }
    updateToolbarStates();
    handleFloatingToolbar();
    syncEmptyParagraphPlaceholder();
});

// 4. Floating Toolbar on Text Selection
function handleFloatingToolbar() {
    if (isReadOnly || isSourceMode) {
        floatingToolbar.classList.add('hidden');
        return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !editor.contains(sel.anchorNode)) {
        floatingToolbar.classList.add('hidden');
        return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0) {
        floatingToolbar.classList.add('hidden');
        return;
    }
    floatingToolbar.classList.remove('hidden');
    const toolbarWidth = floatingToolbar.offsetWidth || 240;
    const top = Math.max(10, rect.top - 44);
    const left = Math.min(window.innerWidth - toolbarWidth - 12, Math.max(12, rect.left + rect.width / 2 - toolbarWidth / 2));
    floatingToolbar.style.top = `${top}px`;
    floatingToolbar.style.left = `${left}px`;
}

// 5. Component Picker ("/" Slash Menu)
const SLASH_COMMANDS = [
    { id: 'p', title: 'Akapit', desc: 'Zwykły blok tekstowy', icon: 'pilcrow', action: () => applyBlockFormat('P', 'Akapit') },
    { id: 'h1', title: 'Nagłówek 1', desc: 'Duży tytuł sekcji', icon: 'heading-1', action: () => applyBlockFormat('H1', 'Nagłówek 1') },
    { id: 'h2', title: 'Nagłówek 2', desc: 'Średni nagłówek sekcji', icon: 'heading-2', action: () => applyBlockFormat('H2', 'Nagłówek 2') },
    { id: 'h3', title: 'Nagłówek 3', desc: 'Mały podtytuł', icon: 'heading-3', action: () => applyBlockFormat('H3', 'Nagłówek 3') },
    { id: 'bullet', title: 'Lista punktowana', desc: 'Prosta lista z punktami', icon: 'list', action: () => execCmd('insertUnorderedList') },
    { id: 'number', title: 'Lista numerowana', desc: 'Lista z kolejnymi numerami', icon: 'list-ordered', action: () => execCmd('insertOrderedList') },
    { id: 'checklist', title: 'Lista zadań', desc: 'Interaktywne pola wyboru', icon: 'check-square', action: () => insertBlockType('checklist') },
    { id: 'quote', title: 'Cytat', desc: 'Wyróżniony blok cytatu', icon: 'quote', action: () => applyBlockFormat('BLOCKQUOTE', 'Cytat') },
    { id: 'pullquote', title: 'Wyróżniony cytat', desc: 'Duży cytat redakcyjny', icon: 'message-square-quote', action: () => insertBlockType('pullquote') },
    { id: 'code', title: 'Blok kodu', desc: 'Fragment kodu źródłowego', icon: 'code', action: () => insertBlockType('code') },
    { id: 'table', title: 'Tabela', desc: 'Tabela 3 kolumny × 3 wiersze', icon: 'table', action: () => insertBlockType('table') },
    { id: 'columns', title: '2 Kolumny', desc: 'Układ dwukolumnowy', icon: 'columns-2', action: () => insertBlockType('columns') },
    { id: 'card', title: 'Karta informacyjna', desc: 'Wyróżniona ramka z treścią', icon: 'credit-card', action: () => insertBlockType('card') },
    { id: 'collapsible', title: 'Sekcja rozwijana', desc: 'Zwijany panel szczegółów', icon: 'chevrons-up-down', action: () => insertBlockType('collapsible') },
    { id: 'equation', title: 'Równanie', desc: 'Wzór matematyczny', icon: 'sigma', action: () => insertBlockType('equation') },
    { id: 'poll', title: 'Ankieta', desc: 'Interaktywne głosowanie', icon: 'bar-chart-2', action: () => insertBlockType('poll') },
    { id: 'review', title: 'Recenzja', desc: 'Ocena gwiazdkowa z opisem', icon: 'star', action: () => insertBlockType('review') },
    { id: 'datetime', title: 'Data i czas', desc: 'Znacznik bieżącej daty', icon: 'calendar', action: () => insertBlockType('datetime') },
    { id: 'hr', title: 'Linia pozioma', desc: 'Separator sekcji', icon: 'minus', action: () => insertBlockType('hr') },
    { id: 'image', title: 'Obraz', desc: 'Wstaw obraz z adresu URL', icon: 'image', action: () => openImageModal() },
];

function renderSlashMenu() {
    const filtered = SLASH_COMMANDS.filter(item =>
        item.title.toLowerCase().includes(slashQuery.toLowerCase()) ||
        item.id.toLowerCase().includes(slashQuery.toLowerCase())
    );
    if (filtered.length === 0) {
        closeSlashMenu();
        return;
    }
    selectedSlashIndex = Math.min(selectedSlashIndex, filtered.length - 1);
    slashMenuItems.innerHTML = filtered.map((item, idx) => `
        <button type="button" data-idx="${idx}" onclick="executeSlashCommand('${item.id}')" class="slash-item ${idx === selectedSlashIndex ? 'is-selected' : ''}">
          <div class="slash-icon-box">
            <i data-lucide="${item.icon}" class="icon-sm"></i>
          </div>
          <div>
            <div class="slash-item-title">${item.title}</div>
            <div class="slash-item-desc">${item.desc}</div>
          </div>
        </button>
      `).join('');
    lucide.createIcons();
}

function openSlashMenu() {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    slashActive = true;
    slashQuery = '';
    selectedSlashIndex = 0;
    renderSlashMenu();
    slashMenu.classList.remove('hidden');
    const top = Math.min(window.innerHeight - 330, rect.bottom + 8);
    const left = Math.min(window.innerWidth - 300, Math.max(16, rect.left));
    slashMenu.style.top = `${top}px`;
    slashMenu.style.left = `${left}px`;
}

function closeSlashMenu() {
    slashActive = false;
    slashQuery = '';
    slashMenu.classList.add('hidden');
}

function executeSlashCommand(id) {
    editor.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel.rangeCount) {
        const node = sel.anchorNode;
        if (node && node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;
            const slashIdx = text.lastIndexOf('/' + slashQuery);
            if (slashIdx !== -1) {
                node.textContent = text.slice(0, slashIdx) + text.slice(slashIdx + 1 + slashQuery.length);
                const range = document.createRange();
                range.setStart(node, slashIdx);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
                saveSelection();
            }
        }
    }
    closeSlashMenu();
    const cmd = SLASH_COMMANDS.find(c => c.id === id);
    if (cmd) cmd.action();
    updateCounts();
}

// 6. Markdown Shortcuts & Keyboard Handlers
editor.addEventListener('keydown', (e) => {
    if (isReadOnly) return;

    if (slashActive) {
        const items = slashMenuItems.querySelectorAll('button');
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedSlashIndex = (selectedSlashIndex + 1) % items.length;
            renderSlashMenu();
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedSlashIndex = (selectedSlashIndex - 1 + items.length) % items.length;
            renderSlashMenu();
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            items[selectedSlashIndex]?.click();
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            closeSlashMenu();
            return;
        }
    }

    if (e.key === ' ') {
        const sel = window.getSelection();
        if (sel.rangeCount) {
            const node = sel.anchorNode;
            if (node && node.nodeType === Node.TEXT_NODE) {
                const textBefore = node.textContent.slice(0, sel.anchorOffset);
                if (textBefore === '#') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(1);
                    applyBlockFormat('H1', 'Nagłówek 1');
                } else if (textBefore === '##') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(2);
                    applyBlockFormat('H2', 'Nagłówek 2');
                } else if (textBefore === '###') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(3);
                    applyBlockFormat('H3', 'Nagłówek 3');
                } else if (textBefore === '>') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(1);
                    applyBlockFormat('BLOCKQUOTE', 'Cytat');
                } else if (textBefore === '-' || textBefore === '*') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(1);
                    execCmd('insertUnorderedList');
                } else if (textBefore === '1.') {
                    e.preventDefault();
                    node.textContent = node.textContent.slice(2);
                    execCmd('insertOrderedList');
                }
            }
        }
    }

    if (e.key === 'Tab') {
        e.preventDefault();
        execCmd(e.shiftKey ? 'outdent' : 'indent');
    }
});

editor.addEventListener('keyup', (e) => {
    if (isReadOnly) return;
    if (e.key === '/') {
        openSlashMenu();
        return;
    }
    if (slashActive) {
        const sel = window.getSelection();
        if (sel.rangeCount && sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
            const text = sel.anchorNode.textContent.slice(0, sel.anchorOffset);
            const idx = text.lastIndexOf('/');
            if (idx === -1) {
                closeSlashMenu();
            } else {
                slashQuery = text.slice(idx + 1);
                renderSlashMenu();
            }
        } else {
            closeSlashMenu();
        }
    }
});

// 7. Block Insertion Factory
function placeCaretInElement(el) {
    editor.focus();
    const range = document.createRange();
    if (el.childNodes.length === 1 && el.firstChild.nodeName === 'BR') {
        range.setStart(el, 0);
        range.collapse(true);
    } else {
        range.selectNodeContents(el);
        range.collapse(false);
    }
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    saveSelection();
}

function isParagraphEmpty(p) {
    if (!p || p.tagName !== 'P') return false;
    if (p.querySelector('img, svg, table, hr, .datetime-pill, .editor-block-wrapper')) return false;
    return p.textContent.replace(/\u200B|\u00A0/g, '').trim() === '';
}

function syncEmptyParagraphPlaceholder() {
    if (isSourceMode) return;
    editor.querySelectorAll('p.is-empty-placeholder').forEach((p) => {
        p.classList.remove('is-empty-placeholder');
    });

    const sel = window.getSelection();
    let activeP = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        const el = sel.anchorNode.nodeType === Node.ELEMENT_NODE ? sel.anchorNode : sel.anchorNode.parentElement;
        activeP = el?.closest('#editor-surface > p') || null;
    }

    const lastP = editor.lastElementChild?.tagName === 'P' ? editor.lastElementChild : null;
    const targetP = (activeP && isParagraphEmpty(activeP)) ? activeP : (lastP && isParagraphEmpty(lastP) ? lastP : null);

    if (targetP) {
        targetP.setAttribute('data-placeholder', NEW_PARAGRAPH_PLACEHOLDER);
        targetP.classList.add('is-empty-placeholder');
    }
}

function createEmptyParagraph() {
    const p = document.createElement('p');
    p.setAttribute('data-placeholder', NEW_PARAGRAPH_PLACEHOLDER);
    p.classList.add('is-empty-placeholder');
    p.innerHTML = '<br>';
    return p;
}

function ensureTrailingParagraph(focusIt = false) {
    if (isReadOnly || isSourceMode) return;
    let last = editor.lastElementChild;
    if (!last || last.tagName !== 'P' || last.getAttribute('contenteditable') === 'false') {
        const p = createEmptyParagraph();
        editor.appendChild(p);
        last = p;
    } else if (!last.hasAttribute('data-placeholder')) {
        last.setAttribute('data-placeholder', NEW_PARAGRAPH_PLACEHOLDER);
    }
    if (focusIt) {
        placeCaretInElement(last);
    }
}

function insertBlockHtml(html) {
    const temp = document.createElement('div');
    temp.innerHTML = html.trim();
    const nodes = Array.from(temp.childNodes);

    const sel = window.getSelection();
    let anchorBlock = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        let node = sel.anchorNode;
        while (node && node.parentNode !== editor) {
            node = node.parentNode;
        }
        if (node && node.parentNode === editor) {
            anchorBlock = node;
        }
    }

    const pAfter = createEmptyParagraph();

    const frag = document.createDocumentFragment();
    nodes.forEach((n) => frag.appendChild(n));
    frag.appendChild(pAfter);

    if (anchorBlock) {
        anchorBlock.after(frag);
    } else {
        editor.appendChild(frag);
    }

    lucide.createIcons();
    placeCaretInElement(pAfter);
}

function insertBlockType(type) {
    if (isReadOnly) return;
    if (isSourceMode) {
        showToast('Przełącz na widok wizualny, aby wstawiać bloki');
        return;
    }
    editor.focus();
    restoreSelection();
    let html = '';

    switch (type) {
        case 'hr':
            html = '<hr><p><br></p>';
            break;
        case 'code':
            html = '<pre><code>// Wpisz swój kod tutaj...</code></pre><p><br></p>';
            break;
        case 'table':
            html = `
            <table>
              <thead>
                <tr><th>Nagłówek 1</th><th>Nagłówek 2</th><th>Nagłówek 3</th></tr>
              </thead>
              <tbody>
                <tr><td>Komórka 1</td><td>Komórka 2</td><td>Komórka 3</td></tr>
                <tr><td>Komórka 4</td><td>Komórka 5</td><td>Komórka 6</td></tr>
              </tbody>
            </table><p><br></p>`;
            break;
        case 'checklist':
            html = `
            <div class="editor-block-wrapper checklist-item" contenteditable="false">
              <input type="checkbox" onchange="this.parentElement.classList.toggle('checked', this.checked)" />
              <span contenteditable="true">Nowe zadanie do wykonania</span>
            </div><p><br></p>`;
            break;
        case 'columns':
            html = `
            <div class="editor-block-wrapper columns-grid" contenteditable="false">
              <div contenteditable="true" class="column-box">Kolumna 1 — kliknij, aby edytować</div>
              <div contenteditable="true" class="column-box">Kolumna 2 — kliknij, aby edytować</div>
            </div><p><br></p>`;
            break;
        case 'card':
            html = `
            <div class="editor-block-wrapper card-block" contenteditable="false">
              <div class="card-block-header">
                <i data-lucide="pin" class="icon-sm"></i>
                <span contenteditable="true">Tytuł karty informacyjnej</span>
              </div>
              <div contenteditable="true" class="card-block-text">Opis lub kluczowa informacja wewnątrz karty.</div>
            </div><p><br></p>`;
            break;
        case 'collapsible':
            html = `
            <details class="editor-block-wrapper collapsible-block" open>
              <summary>Kliknij, aby rozwinąć / zwinąć sekcję</summary>
              <div class="collapsible-body">Ukryta treść szczegółowa wewnątrz sekcji rozwijanej.</div>
            </details><p><br></p>`;
            break;
        case 'pullquote':
            html = `
            <div class="editor-block-wrapper pullquote-block" contenteditable="false">
              <div contenteditable="true" class="pullquote-text">„Design to nie tylko wygląd i odczucia. Design to sposób, w jaki coś działa.”</div>
              <div contenteditable="true" class="pullquote-author">— Autor cytatu</div>
            </div><p><br></p>`;
            break;
        case 'equation':
            html = `
            <div class="editor-block-wrapper equation-block" contenteditable="false">
              <span contenteditable="true">E = mc² &nbsp;|&nbsp; ∫ f(x) dx = F(b) - F(a)</span>
            </div><p><br></p>`;
            break;
        case 'poll':
            html = `
            <div class="editor-block-wrapper poll-block" contenteditable="false">
              <div class="poll-title" style="display:flex; align-items:center; gap:0.5rem;">
                <i data-lucide="bar-chart-2" class="icon-sm"></i>
                <span contenteditable="true">Którą funkcję edytora lubisz najbardziej?</span>
              </div>
              <div class="poll-options">
                <div onclick="votePoll(this)" class="poll-opt">
                  <span>Menu ukośnika (/)</span>
                  <span class="poll-votes" data-votes="4" style="font-size:0.75rem; font-weight:500;">4 głosy</span>
                </div>
                <div onclick="votePoll(this)" class="poll-opt">
                  <span>Skróty Markdown</span>
                  <span class="poll-votes" data-votes="7" style="font-size:0.75rem; font-weight:500;">7 głosów</span>
                </div>
              </div>
            </div><p><br></p>`;
            break;
        case 'review':
            html = `
            <div class="editor-block-wrapper review-block" contenteditable="false">
              <div class="review-header">
                <strong contenteditable="true">Recenzja produktu</strong>
                <span onclick="cycleStars(this)" class="review-stars" title="Kliknij, aby zmienić ocenę">★★★★★</span>
              </div>
              <p contenteditable="true" class="review-text">Świetna wydajność, przejrzysty interfejs i pełna responsywność.</p>
            </div><p><br></p>`;
            break;
        case 'datetime':
            const nowStr = new Date().toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });
            html = `<span class="datetime-pill" contenteditable="false"><i data-lucide="calendar" class="icon-sm"></i><span>${nowStr}</span></span>&nbsp;`;
            break;
    }

    if (type === 'datetime') {
        document.execCommand('insertHTML', false, html);
        lucide.createIcons();
        ensureTrailingParagraph(false);
    } else {
        insertBlockHtml(html.replace(/<p><br><\/p>\s*$/, ''));
    }
    updateCounts();
}

function votePoll(el) {
    if (isReadOnly) return;
    const badge = el.querySelector('.poll-votes');
    const count = parseInt(badge.dataset.votes || '0', 10) + 1;
    badge.dataset.votes = count;
    badge.textContent = `${count} głosów`;
    saveToLocalStorage();
    showToast('Oddano głos w ankiecie!');
}

function cycleStars(el) {
    if (isReadOnly) return;
    const states = ['★☆☆☆☆', '★★☆☆☆', '★★★☆☆', '★★★★☆', '★★★★★'];
    const next = states[(states.indexOf(el.textContent.trim()) + 1) % states.length];
    el.textContent = next;
    saveToLocalStorage();
}

// 8. DraggableBlockPlugin
const scrollContainer = document.getElementById('editor-scroll-container');
scrollContainer.addEventListener('click', (e) => {
    if (isReadOnly || isSourceMode) return;
    if (e.target === scrollContainer || e.target === editor) {
        ensureTrailingParagraph(true);
    }
});
scrollContainer.addEventListener('mousemove', (e) => {
    if (isReadOnly || isSourceMode) return;
    const target = e.target.closest('#editor-surface > *');
    if (target && editor.contains(target)) {
        hoveredBlock = target;
        const rect = target.getBoundingClientRect();
        const containerRect = scrollContainer.getBoundingClientRect();
        dragHandle.style.top = `${rect.top - containerRect.top + scrollContainer.scrollTop + 4}px`;
        dragHandle.classList.add('is-visible');
    }
});

scrollContainer.addEventListener('mouseleave', () => {
    dragHandle.classList.remove('is-visible');
});

dragHandle.setAttribute('draggable', 'true');
dragHandle.addEventListener('dragstart', (e) => {
    if (!hoveredBlock) return;
    draggedBlock = hoveredBlock;
    draggedBlock.style.opacity = '0.4';
    e.dataTransfer.effectAllowed = 'move';
});

dragHandle.addEventListener('dragend', () => {
    if (draggedBlock) draggedBlock.style.opacity = '1';
    draggedBlock = null;
    saveToLocalStorage();
});

editor.addEventListener('dragover', (e) => {
    if (!draggedBlock) return;
    e.preventDefault();
    const target = e.target.closest('#editor-surface > *');
    if (target && target !== draggedBlock) {
        const rect = target.getBoundingClientRect();
        const after = (e.clientY - rect.top) > rect.height / 2;
        if (after) {
            target.after(draggedBlock);
        } else {
            target.before(draggedBlock);
        }
    }
});

// 9. ActivityBar Controls
function toggleSpeechToText() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        showToast('Twoja przeglądarka nie obsługuje rozpoznawania mowy.');
        return;
    }
    if (activeRecognition) {
        activeRecognition.stop();
        return;
    }
    const btn = document.getElementById('speech-btn');
    const label = document.getElementById('speech-label');
    const recognition = new SpeechRecognition();
    activeRecognition = recognition;
    recognition.lang = document.documentElement.lang || 'pl-PL';
    recognition.interimResults = false;

    recognition.onstart = () => {
        btn.classList.add('is-recording');
        label.textContent = 'Słucham...';
    };
    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        if (isSourceMode) {
            sourceEditor.value += (sourceEditor.value ? ' ' : '') + transcript;
            editor.innerHTML = sourceEditor.value;
        } else {
            editor.focus();
            restoreSelection();
            document.execCommand('insertText', false, transcript + ' ');
        }
        updateCounts();
    };
    recognition.onerror = () => {
        showToast('Błąd rozpoznawania mowy lub brak dostępu do mikrofonu.');
    };
    recognition.onend = () => {
        activeRecognition = null;
        btn.classList.remove('is-recording');
        label.textContent = 'Dyktuj';
    };
    recognition.start();
}

function toggleReadOnly() {
    isReadOnly = !isReadOnly;
    editor.setAttribute('contenteditable', String(!isReadOnly));
    sourceEditor.readOnly = isReadOnly;

    if (isReadOnly) {
        editor.querySelectorAll('[contenteditable="true"]').forEach((el) => {
            el.setAttribute('data-was-editable', 'true');
            el.setAttribute('contenteditable', 'false');
        });
        editor.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
            cb.disabled = true;
        });
        closeSlashMenu();
        floatingToolbar.classList.add('hidden');
        dragHandle.classList.remove('is-visible');
    } else {
        editor.querySelectorAll('[data-was-editable="true"]').forEach((el) => {
            el.setAttribute('contenteditable', 'true');
            el.removeAttribute('data-was-editable');
        });
        editor.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
            cb.disabled = false;
        });
    }

    const btn = document.getElementById('readonly-btn');
    const icon = btn.querySelector('i, svg');
    const label = document.getElementById('readonly-label');

    if (isReadOnly) {
        btn.classList.add('is-locked');
        if (icon) icon.setAttribute('data-lucide', 'lock');
        label.textContent = 'Tylko odczyt';
        showToast('Tryb tylko do odczytu włączony');
    } else {
        btn.classList.remove('is-locked');
        if (icon) icon.setAttribute('data-lucide', 'lock-open');
        label.textContent = 'Edycja';
        showToast('Tryb edycji włączony');
    }
    lucide.createIcons();
}

function changeLanguage(val) {
    const [lang, dir] = val.split('|');
    document.documentElement.lang = lang;
    wrapper.setAttribute('dir', dir);
    saveToLocalStorage();
    showToast(`Język: ${lang.toUpperCase()} (${dir.toUpperCase()})`);
}

// 10. Find & Replace + Export + Markdown Import + Theme + Fullscreen + New Tab Preview
function toggleFullscreen() {
    const btn = document.getElementById('fullscreen-btn');
    const icon = btn.querySelector('i, svg');
    const isExpanded = wrapper.classList.contains('is-fullscreen');

    if (!isExpanded) {
        wrapper.classList.add('is-fullscreen');
        if (icon) icon.setAttribute('data-lucide', 'minimize-2');
        btn.title = 'Zmniejsz do okna';
        showToast('Dopasowano do wielkości karty');
    } else {
        wrapper.classList.remove('is-fullscreen');
        if (icon) icon.setAttribute('data-lucide', 'maximize-2');
        btn.title = 'Wypełnij kartę';
        showToast('Widok wyśrodkowany');
    }
    lucide.createIcons();
}

function openPreviewTab() {
    const previewWindow = window.open('', '_blank');
    if (!previewWindow) {
        showToast('Przeglądarka zablokowała otwarcie nowej karty (pop-up).');
        return;
    }

    const isDark = document.documentElement.classList.contains('dark');
    const dir = wrapper.getAttribute('dir') || 'ltr';
    const lang = document.documentElement.lang || 'pl';
    const currentFont = editor.style.fontFamily || "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
    const currentSize = editor.style.fontSize || '16px';
    const contentHtml = isSourceMode ? sourceEditor.value : editor.innerHTML;

    const previewDoc = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}" class="${isDark ? 'dark' : ''}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Podgląd dokumentu — Editor X</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Playfair+Display:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #ffffff;
      --fg: #09090b;
      --muted: #f4f4f5;
      --muted-fg: #71717a;
      --border: #e4e4e7;
      --primary: #18181b;
    }
    .dark {
      --bg: #09090b;
      --fg: #fafafa;
      --muted: #27272a;
      --muted-fg: #a1a1aa;
      --border: #27272a;
      --primary: #fafafa;
    }
    *, *::before, *::after { box-sizing: border-box; border-radius: 0px !important; scrollbar-width: none; }
    :focus-visible { outline: 1px solid var(--primary); outline-offset: 2px; border-radius: 0px !important; }
    .icon-sm { width: 0.875rem; height: 0.875rem; flex-shrink: 0; }
    body {
      margin: 0;
      padding: 2.5rem 1.5rem 5rem;
      min-height: 100vh;
      background-color: var(--bg);
      color: var(--fg);
      font-family: ${currentFont};
      font-size: ${currentSize};
      line-height: 1.7;
      -webkit-font-smoothing: antialiased;
    }
    body.pattern-grid {
      background-image:
        linear-gradient(to right, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px),
        linear-gradient(to bottom, color-mix(in srgb, var(--border) 55%, transparent) 1px, transparent 1px);
      background-size: 24px 24px;
    }
    body.pattern-dots {
      background-image: radial-gradient(color-mix(in srgb, var(--muted-fg) 40%, transparent) 1px, transparent 1px);
      background-size: 20px 20px;
    }
    body.pattern-lines {
      background-image: linear-gradient(to bottom, transparent 27px, color-mix(in srgb, var(--border) 65%, transparent) 28px);
      background-size: 100% 28px;
    }
    body.pattern-blueprint {
      background-image:
        linear-gradient(to right, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px),
        linear-gradient(to bottom, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px),
        linear-gradient(to right, color-mix(in srgb, var(--border) 30%, transparent) 1px, transparent 1px),
        linear-gradient(to bottom, color-mix(in srgb, var(--border) 30%, transparent) 1px, transparent 1px);
      background-size: 80px 80px, 80px 80px, 16px 16px, 16px 16px;
    }
    body.pattern-diagonal {
      background-image: repeating-linear-gradient(
        -45deg,
        transparent,
        transparent 12px,
        color-mix(in srgb, var(--border) 45%, transparent) 12px,
        color-mix(in srgb, var(--border) 45%, transparent) 13px
      );
    }
    .preview-container { max-width: 72rem; margin: 0 auto; }
    .preview-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 0.75rem;
      margin-bottom: 2rem;
      border: 1px solid var(--border);
      background-color: var(--muted);
      font-family: 'Inter', sans-serif;
      font-size: 0.75rem;
      color: var(--muted-fg);
    }
    .print-btn {
      padding: 0.25rem 0.625rem;
      border: 1px solid var(--border);
      background-color: var(--bg);
      color: var(--fg);
      font-family: inherit;
      font-size: 0.75rem;
      cursor: pointer;
    }
    h1 { font-size: 2.15rem; font-weight: 700; letter-spacing: -0.025em; line-height: 1.2; margin: 0.5rem 0 1rem; }
    h2 { font-size: 1.5rem; font-weight: 600; letter-spacing: -0.02em; line-height: 1.3; margin: 1.75rem 0 0.75rem; padding-bottom: 0.35rem; border-bottom: 1px solid var(--border); }
    h3 { font-size: 1.2rem; font-weight: 600; margin: 1.25rem 0 0.5rem; }
    p { margin: 0.5rem 0; }
    ul { list-style-type: disc; padding-inline-start: 1.5rem; margin: 0.75rem 0; }
    ol { list-style-type: decimal; padding-inline-start: 1.5rem; margin: 0.75rem 0; }
    li { margin: 0.25rem 0; }
    blockquote { border-inline-start: 3px solid var(--primary); padding: 0.5rem 1rem; margin: 1rem 0; background-color: var(--muted); color: var(--muted-fg); font-style: italic; }
    code:not(pre code) { font-family: 'JetBrains Mono', monospace; font-size: 0.85em; background-color: var(--muted); padding: 0.15rem 0.4rem; border: 1px solid var(--border); }
    pre { font-family: 'JetBrains Mono', monospace; font-size: 0.875rem; background-color: #141417; color: #f4f4f5; padding: 1rem 1.15rem; margin: 1rem 0; overflow-x: auto; border: 1px solid var(--border); }
    hr { border: none; border-top: 1px solid var(--border); margin: 1.5rem 0; }
    a { color: #2563eb; text-decoration: underline; text-underline-offset: 3px; }
    .dark a { color: #60a5fa; }
    table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; font-size: 0.9rem; }
    th, td { border: 1px solid var(--border); padding: 0.55rem 0.75rem; text-align: start; }
    th { background-color: var(--muted); font-weight: 600; }
    .editor-block-wrapper { margin: 1rem 0; }
    .checklist-item { display: flex; align-items: center; gap: 0.625rem; margin: 0.375rem 0; }
    .checklist-item.checked span { text-decoration: line-through; color: var(--muted-fg); }
    .columns-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    @media (max-width: 768px) { .columns-grid { grid-template-columns: 1fr; } }
    .column-box, .card-block, .collapsible-block, .poll-block, .review-block { border: 1px solid var(--border); padding: 1rem; }
    .collapsible-block { padding: 0; }
    .collapsible-block summary { padding: 0.75rem 1rem; font-weight: 500; background-color: var(--muted); cursor: pointer; }
    .collapsible-body { padding: 0.75rem 1rem; border-top: 1px solid var(--border); }
    .pullquote-block { margin: 1.5rem 0; padding: 1.5rem 1rem; border-top: 2px solid var(--primary); border-bottom: 2px solid var(--primary); text-align: center; }
    .pullquote-text { font-family: 'Playfair Display', Georgia, serif; font-size: 1.25rem; font-style: italic; font-weight: 600; }
    .pullquote-author { margin-top: 0.5rem; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted-fg); }
    .equation-block { padding: 1rem; border: 1px solid var(--border); background-color: var(--muted); text-align: center; font-family: 'Merriweather', serif; font-size: 1.125rem; }
    .datetime-pill { display: inline-flex; align-items: center; gap: 0.375rem; border: 1px solid var(--border); background-color: var(--muted); padding: 0.125rem 0.5rem; font-size: 0.75rem; }
    .image-figure { margin: 1rem 0; border: 1px solid var(--border); padding: 0.5rem; }
    .image-figure img { display: block; width: 100%; max-height: 24rem; object-fit: cover; }
    .image-caption { margin-top: 0.5rem; text-align: center; font-size: 0.75rem; color: var(--muted-fg); }
    @media print { .preview-banner { display: none; } body { padding: 0; } }
  </style>
</head>
<body class="${currentPattern !== 'none' ? `pattern-${currentPattern}` : ''}">
  <div class="preview-container">
    <div class="preview-banner">
      <span>Podgląd dokumentu — Editor X</span>
      <button type="button" class="print-btn" onclick="window.print()">Drukuj / Zapisz PDF</button>
    </div>
    <article>${contentHtml}</article>
  </div>
</body>
</html>`;

    previewWindow.document.open();
    previewWindow.document.write(previewDoc);
    previewWindow.document.close();
    showToast('Otwarto podgląd w nowej karcie');
}

function toggleFindReplace() {
    const bar = document.getElementById('find-replace-bar');
    bar.classList.toggle('hidden');
    if (!bar.classList.contains('hidden')) {
        document.getElementById('find-input').focus();
    }
}

document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFindReplace();
    }
});

function performReplaceAll() {
    const findVal = document.getElementById('find-input').value;
    const replaceVal = document.getElementById('replace-input').value;
    if (!findVal) return;
    const regex = new RegExp(findVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    let count = 0;
    if (isSourceMode) {
        const matches = sourceEditor.value.match(regex);
        count = matches ? matches.length : 0;
        sourceEditor.value = sourceEditor.value.replace(regex, replaceVal);
        editor.innerHTML = sourceEditor.value;
    } else {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        const textNodes = [];
        let node;
        while ((node = walker.nextNode())) textNodes.push(node);
        textNodes.forEach((tn) => {
            const matches = tn.nodeValue.match(regex);
            if (matches) {
                count += matches.length;
                tn.nodeValue = tn.nodeValue.replace(regex, replaceVal);
            }
        });
    }
    updateCounts();
    showToast(count > 0 ? `Zamieniono ${count} wystąpień "${findVal}"` : `Nie znaleziono "${findVal}"`);
}

function exportMarkdown() {
    const text = editor.innerText;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'editor-x-dokument.md';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Wyeksportowano plik editor-x-dokument.md');
}

function exportHtml() {
    const isDark = document.documentElement.classList.contains('dark');
    const dir = wrapper.getAttribute('dir') || 'ltr';
    const lang = document.documentElement.lang || 'pl';
    const currentFont = editor.style.fontFamily || "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
    const currentSize = editor.style.fontSize || '16px';
    const contentHtml = isSourceMode ? sourceEditor.value : editor.innerHTML;

    const fullHtml = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}" class="${isDark ? 'dark' : ''}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Dokument — Editor X</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Playfair+Display:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root { --bg: #ffffff; --fg: #09090b; --muted: #f4f4f5; --muted-fg: #71717a; --border: #e4e4e7; --primary: #18181b; }
    .dark { --bg: #09090b; --fg: #fafafa; --muted: #27272a; --muted-fg: #a1a1aa; --border: #27272a; --primary: #fafafa; }
    *, *::before, *::after { box-sizing: border-box; border-radius: 0px !important; scrollbar-width: none; }
    *:focus { outline: 1px solid var(--primary) !important; outline-offset: 2px; border-radius: 0px !important; }
    .icon-sm { width: 0.875rem; height: 0.875rem; flex-shrink: 0; }
    body { margin: 0; padding: 2.5rem 1.5rem 5rem; background-color: var(--bg); color: var(--fg); font-family: ${currentFont}; font-size: ${currentSize}; line-height: 1.7; -webkit-font-smoothing: antialiased; }
    article { max-width: 72rem; margin: 0 auto; }
    h1 { font-size: 2.15rem; font-weight: 700; letter-spacing: -0.025em; line-height: 1.2; margin: 0.5rem 0 1rem; }
    h2 { font-size: 1.5rem; font-weight: 600; letter-spacing: -0.02em; line-height: 1.3; margin: 1.75rem 0 0.75rem; padding-bottom: 0.35rem; border-bottom: 1px solid var(--border); }
    h3 { font-size: 1.2rem; font-weight: 600; margin: 1.25rem 0 0.5rem; }
    p { margin: 0.5rem 0; }
    ul { list-style-type: disc; padding-inline-start: 1.5rem; margin: 0.75rem 0; }
    ol { list-style-type: decimal; padding-inline-start: 1.5rem; margin: 0.75rem 0; }
    li { margin: 0.25rem 0; }
    blockquote { border-inline-start: 3px solid var(--primary); padding: 0.5rem 1rem; margin: 1rem 0; background-color: var(--muted); color: var(--muted-fg); font-style: italic; }
    code:not(pre code) { font-family: 'JetBrains Mono', monospace; font-size: 0.85em; background-color: var(--muted); padding: 0.15rem 0.4rem; border: 1px solid var(--border); }
    pre { font-family: 'JetBrains Mono', monospace; font-size: 0.875rem; background-color: #141417; color: #f4f4f5; padding: 1rem 1.15rem; margin: 1rem 0; overflow-x: auto; border: 1px solid var(--border); }
    hr { border: none; border-top: 1px solid var(--border); margin: 1.5rem 0; }
    a { color: #2563eb; text-decoration: underline; text-underline-offset: 3px; }
    .dark a { color: #60a5fa; }
    table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; font-size: 0.9rem; }
    th, td { border: 1px solid var(--border); padding: 0.55rem 0.75rem; text-align: start; }
    th { background-color: var(--muted); font-weight: 600; }
    .editor-block-wrapper { margin: 1rem 0; }
    .checklist-item { display: flex; align-items: center; gap: 0.625rem; margin: 0.375rem 0; }
    .checklist-item.checked span { text-decoration: line-through; color: var(--muted-fg); }
    .columns-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    @media (max-width: 768px) { .columns-grid { grid-template-columns: 1fr; } }
    .column-box, .card-block, .collapsible-block, .poll-block, .review-block { border: 1px solid var(--border); padding: 1rem; }
    .card-block-header { display: flex; align-items: center; gap: 0.5rem; font-weight: 600; margin-bottom: 0.375rem; }
    .collapsible-block { padding: 0; }
    .collapsible-block summary { padding: 0.75rem 1rem; font-weight: 500; background-color: var(--muted); cursor: pointer; }
    .collapsible-body { padding: 0.75rem 1rem; border-top: 1px solid var(--border); }
    .pullquote-block { margin: 1.5rem 0; padding: 1.5rem 1rem; border-top: 2px solid var(--primary); border-bottom: 2px solid var(--primary); text-align: center; }
    .pullquote-text { font-family: 'Playfair Display', Georgia, serif; font-size: 1.25rem; font-style: italic; font-weight: 600; }
    .pullquote-author { margin-top: 0.5rem; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted-fg); }
    .equation-block { padding: 1rem; border: 1px solid var(--border); background-color: var(--muted); text-align: center; font-family: 'Merriweather', serif; font-size: 1.125rem; }
    .datetime-pill { display: inline-flex; align-items: center; gap: 0.375rem; border: 1px solid var(--border); background-color: var(--muted); padding: 0.125rem 0.5rem; font-size: 0.75rem; }
    .image-figure { margin: 1rem 0; border: 1px solid var(--border); padding: 0.5rem; }
    .image-figure img { display: block; width: 100%; max-height: 24rem; object-fit: cover; }
    .image-caption { margin-top: 0.5rem; text-align: center; font-size: 0.75rem; color: var(--muted-fg); }
  </style>
</head>
<body>
  <article>${contentHtml}</article>
</body>
</html>`;

    const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'editor-x-dokument.html';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Zapisano plik editor-x-dokument.html');
}

function applyEditorPattern(pattern, silent = false) {
    const viewport = document.getElementById('editor-scroll-container');
    if (!viewport) return;
    const patterns = ['grid', 'dots', 'lines', 'blueprint', 'diagonal'];
    patterns.forEach((p) => viewport.classList.remove(`pattern-${p}`));
    currentPattern = patterns.includes(pattern) ? pattern : 'none';
    if (currentPattern !== 'none') {
        viewport.classList.add(`pattern-${currentPattern}`);
    }
    if (!silent) {
        closeDropdowns();
        saveToLocalStorage();
    }
}

function toggleDarkMode() {
    document.documentElement.classList.add('theme-switching');

    const isDark = document.documentElement.classList.toggle('dark');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
    lucide.createIcons();
    saveToLocalStorage();

    // Wymuś reflow, aby przeglądarka natychmiast zastosowała brak tranzycji
    void window.getComputedStyle(document.documentElement).cssText;

    setTimeout(() => {
        document.documentElement.classList.remove('theme-switching');
    }, 50);
}

// 11. Markdown Parser & Paste Handler
function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function parseInlineMarkdown(text) {
    let out = escapeHtml(text);
    out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<figure class="image-figure" contenteditable="false"><img src="$2" alt="$1" onerror="this.src=\'https://placehold.co/800x400/e2e8f0/475569?text=Obraz+Markdown\'" /><figcaption class="image-caption">$1</figcaption></figure>');
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/~~([^~]+)~~/g, '<s>$1</s>');
    return out;
}

function markdownToHtml(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    let html = '';
    let inCodeBlock = false;
    let codeLines = [];
    let inUl = false;
    let inOl = false;
    let inTable = false;
    let tableRows = [];

    const closeLists = () => {
        if (inUl) { html += '</ul>'; inUl = false; }
        if (inOl) { html += '</ol>'; inOl = false; }
    };

    const flushTable = () => {
        if (!inTable) return;
        let tHtml = '<table>';
        let tbodyOpened = false;
        tableRows.forEach((row, idx) => {
            if (idx === 1 && /^[\s|:-]+$/.test(row)) return;
            const cells = row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
            const tag = idx === 0 ? 'th' : 'td';
            if (idx === 0) tHtml += '<thead>';
            if (idx > 0 && !tbodyOpened) {
                tHtml += '<tbody>';
                tbodyOpened = true;
            }
            tHtml += '<tr>' + cells.map(c => `<${tag}>${parseInlineMarkdown(c)}</${tag}>`).join('') + '</tr>';
            if (idx === 0) tHtml += '</thead>';
        });
        if (tbodyOpened) tHtml += '</tbody>';
        tHtml += '</table>';
        html += tHtml;
        inTable = false;
        tableRows = [];
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (line.trim().startsWith('```')) {
            closeLists();
            flushTable();
            if (!inCodeBlock) {
                inCodeBlock = true;
                codeLines = [];
            } else {
                html += `<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
                inCodeBlock = false;
            }
            continue;
        }
        if (inCodeBlock) {
            codeLines.push(line);
            continue;
        }

        if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
            closeLists();
            inTable = true;
            tableRows.push(line.trim());
            continue;
        } else if (inTable) {
            flushTable();
        }

        if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
            closeLists();
            html += '<hr>';
            continue;
        }

        const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
        if (headingMatch) {
            closeLists();
            const level = headingMatch[1].length;
            html += `<h${level}>${parseInlineMarkdown(headingMatch[2])}</h${level}>`;
            continue;
        }

        const quoteMatch = line.match(/^>\s?(.*)$/);
        if (quoteMatch) {
            closeLists();
            html += `<blockquote>${parseInlineMarkdown(quoteMatch[1])}</blockquote>`;
            continue;
        }

        const checkMatch = line.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
            closeLists();
            const checked = checkMatch[1].toLowerCase() === 'x';
            html += `
            <div class="editor-block-wrapper checklist-item ${checked ? 'checked' : ''}" contenteditable="false">
              <input type="checkbox" ${checked ? 'checked' : ''} onchange="this.parentElement.classList.toggle('checked', this.checked)" />
              <span contenteditable="true">${parseInlineMarkdown(checkMatch[2])}</span>
            </div>`;
            continue;
        }

        const ulMatch = line.match(/^[-*+]\s+(.*)$/);
        if (ulMatch) {
            if (inOl) { html += '</ol>'; inOl = false; }
            if (!inUl) { html += '<ul>'; inUl = true; }
            html += `<li>${parseInlineMarkdown(ulMatch[1])}</li>`;
            continue;
        }

        const olMatch = line.match(/^\d+\.\s+(.*)$/);
        if (olMatch) {
            if (inUl) { html += '</ul>'; inUl = false; }
            if (!inOl) { html += '<ol>'; inOl = true; }
            html += `<li>${parseInlineMarkdown(olMatch[1])}</li>`;
            continue;
        }

        if (line.trim() === '') {
            closeLists();
            continue;
        }

        closeLists();
        html += `<p>${parseInlineMarkdown(line)}</p>`;
    }

    if (inCodeBlock) {
        html += `<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
    }
    closeLists();
    flushTable();
    return html;
}

function looksLikeMarkdown(text) {
    return /(^#{1,3}\s)|(```)|(^\s*[-*+]\s)|(^\s*\d+\.\s)|(^\s*>\s)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)]+\))|(^\|.+\|$)/m.test(text);
}

editor.addEventListener('paste', (e) => {
    if (isReadOnly) return;
    const htmlData = e.clipboardData?.getData('text/html');
    const plainText = e.clipboardData?.getData('text/plain') || '';
    if (!htmlData && plainText && looksLikeMarkdown(plainText)) {
        e.preventDefault();
        const converted = markdownToHtml(plainText);
        document.execCommand('insertHTML', false, converted);
        updateCounts();
        showToast('Przekonwertowano wklejony kod Markdown');
    }
});

function openImportMarkdownModal() {
    if (isReadOnly) {
        showToast('Wyłącz tryb tylko do odczytu, aby wkleić kod Markdown.');
        return;
    }
    saveSelection();
    openModal(
        'Wklej kod Markdown (MD)',
        `<div style="display:flex; flex-direction:column; gap:0.5rem;">
           <label class="modal-label">Wklej zawartość Markdown — zostanie przekonwertowana na bloki edytora:</label>
           <textarea id="md-paste-input" class="modal-textarea" placeholder="# Tytuł dokumentu&#10;&#10;**Pogrubiony tekst** oraz *kursywa*.&#10;&#10;- Element listy 1&#10;- [ ] Zadanie do zrobienia"></textarea>
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-outline">Anuluj</button>
         <button type="button" onclick="applyImportMarkdown()" class="btn-primary">Wstaw jako bloki</button>`
    );
    setTimeout(() => document.getElementById('md-paste-input')?.focus(), 50);
}

function applyImportMarkdown() {
    const mdVal = document.getElementById('md-paste-input')?.value || '';
    closeModal();
    if (!mdVal.trim()) return;
    const converted = markdownToHtml(mdVal);
    if (isSourceMode) {
        sourceEditor.value += '\n' + formatHtmlSource(converted);
        editor.innerHTML = sourceEditor.value;
    } else {
        restoreSelection();
        editor.focus();
        document.execCommand('insertHTML', false, converted + '<p><br></p>');
        ensureTrailingParagraph(true);
    }
    updateCounts();
    showToast('Wstawiono zawartość z kodu Markdown!');
}

// 12. Modals & Helpers
function openModal(title, bodyHtml, footerHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-footer').innerHTML = footerHtml;
    document.getElementById('modal-overlay').classList.remove('hidden');
    lucide.createIcons();
}

function closeModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
}

document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.getElementById('modal-overlay').classList.contains('hidden')) {
        closeModal();
    }
});

function confirmClearEditor() {
    openModal(
        'Wyczyścić zawartość edytora?',
        '<p>Wszystkie bloki i tekst zostaną usunięte. Tej operacji nie można cofnąć.</p>',
        `<button type="button" onclick="closeModal()" class="btn-outline">Anuluj</button>
         <button type="button" onclick="clearEditorNow()" class="btn-danger">Wyczyść wszystko</button>`
    );
}

function clearEditorNow() {
    const emptyHtml = '<p data-placeholder="Wpisz \'/\' aby otworzyć menu komponentów lub zacznij pisać..."></p>';
    editor.innerHTML = emptyHtml;
    sourceEditor.value = '';
    updateCounts();
    closeModal();
    showToast('Edytor został wyczyszczony');
}

function saveSelection() {
    const sel = window.getSelection();
    if (sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
        savedRange = sel.getRangeAt(0).cloneRange();
    }
}

function restoreSelection() {
    if (savedRange && editor.contains(savedRange.startContainer)) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
    }
}

function openLinkModal() {
    saveSelection();
    openModal(
        'Wstaw odnośnik (URL)',
        `<div style="display:flex; flex-direction:column; gap:0.5rem;">
           <label class="modal-label">Adres URL</label>
           <input id="link-url-input" type="url" placeholder="https://example.com" class="modal-input" />
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-outline">Anuluj</button>
         <button type="button" onclick="applyLink()" class="btn-primary">Zastosuj</button>`
    );
}

function applyLink() {
    const url = document.getElementById('link-url-input').value.trim();
    closeModal();
    if (!url) return;
    restoreSelection();
    execCmd('createLink', url);
}

function openRubyModal() {
    saveSelection();
    const selectedText = savedRange ? savedRange.toString() : 'Tekst';
    openModal(
        'Dodaj adnotację Ruby (furigana)',
        `<div style="display:flex; flex-direction:column; gap:0.75rem;">
           <div>
             <label class="modal-label">Tekst bazowy</label>
             <input id="ruby-base-input" type="text" value="${selectedText}" class="modal-input" />
           </div>
           <div>
             <label class="modal-label">Tekst nadpisany (adnotacja)</label>
             <input id="ruby-rt-input" type="text" placeholder="np. wymowa" class="modal-input" />
           </div>
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-outline">Anuluj</button>
         <button type="button" onclick="applyRuby()" class="btn-primary">Wstaw Ruby</button>`
    );
}

function applyRuby() {
    const base = document.getElementById('ruby-base-input').value.trim();
    const rt = document.getElementById('ruby-rt-input').value.trim();
    closeModal();
    if (!base || !rt) return;
    restoreSelection();
    document.execCommand('insertHTML', false, `<ruby>${base}<rt>${rt}</rt></ruby>&nbsp;`);
}

function openImageModal() {
    saveSelection();
    openModal(
        'Wstaw obraz',
        `<div style="display:flex; flex-direction:column; gap:0.75rem;">
           <div>
             <label class="modal-label">Adres URL obrazu</label>
             <input id="img-url-input" type="url" value="https://placehold.co/800x400/e2e8f0/475569?text=Podglad+Obrazu" class="modal-input" />
           </div>
           <div>
             <label class="modal-label">Podpis obrazu</label>
             <input id="img-caption-input" type="text" placeholder="Opis ilustracji..." class="modal-input" />
           </div>
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-outline">Anuluj</button>
         <button type="button" onclick="applyImage()" class="btn-primary">Wstaw obraz</button>`
    );
}

function applyImage() {
    const url = document.getElementById('img-url-input').value.trim();
    const caption = document.getElementById('img-caption-input').value.trim();
    closeModal();
    if (!url) return;
    restoreSelection();
    const html = `
        <figure class="image-figure" contenteditable="false">
          <img src="${url}" alt="${caption || 'Obraz'}" onerror="this.src='https://placehold.co/800x400/e2e8f0/475569?text=Nie+mo%C5%BCna+za%C5%82adowa%C4%87+obrazu'" />
          ${caption ? `<figcaption class="image-caption">${caption}</figcaption>` : ''}
        </figure>`;
    insertBlockHtml(html);
    updateCounts();
}

const SAVED_DOCS_KEY = 'editor-x-saved-docs-v1';

function getSavedDocs() {
    try {
        const raw = localStorage.getItem(SAVED_DOCS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function setSavedDocs(docs) {
    try {
        localStorage.setItem(SAVED_DOCS_KEY, JSON.stringify(docs));
    } catch {
        showToast('Nie udało się zapisać (brak miejsca w pamięci przeglądarki).');
    }
}

function openLocalSavesModal() {
    const docs = getSavedDocs();
    const listHtml = docs.length === 0
        ? '<p style="font-size:0.8rem; color:hsl(var(--muted-foreground)); margin:0.5rem 0;">Brak zapisanych dokumentów.</p>'
        : `<div class="saves-list">${docs.map((doc) => `
            <div class="save-item">
              <div class="save-item-info">
                <div class="save-item-title">${escapeHtml(doc.name)}</div>
                <div class="save-item-meta">${escapeHtml(doc.updatedAt)} • ${doc.words} słów</div>
              </div>
              <div class="save-item-actions">
                <button type="button" onclick="loadSavedDoc('${doc.id}')" class="btn-outline" title="Wczytaj">Wczytaj</button>
                <button type="button" onclick="overwriteSavedDoc('${doc.id}')" class="btn-outline" title="Nadpisz bieżącą treścią">Nadpisz</button>
                <button type="button" onclick="deleteSavedDoc('${doc.id}')" class="btn-danger" title="Usuń">Usuń</button>
              </div>
            </div>`).join('')}</div>`;

    openModal(
        'Zapisane lokalnie dokumenty',
        `<div>
           <label class="modal-label">Nazwa nowego zapisu</label>
           <div class="saves-save-row">
             <input id="local-save-name" type="text" placeholder="np. Notatki z projektu..." class="modal-input" onkeydown="if(event.key==='Enter') saveCurrentDocToLocal()" />
             <button type="button" onclick="saveCurrentDocToLocal()" class="btn-primary" style="white-space:nowrap;">Zapisz</button>
           </div>
           ${listHtml}
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-outline">Zamknij</button>`
    );
    setTimeout(() => document.getElementById('local-save-name')?.focus(), 50);
}

function saveCurrentDocToLocal() {
    const input = document.getElementById('local-save-name');
    const name = (input?.value || '').trim() || `Dokument ${new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`;
    const html = isSourceMode ? sourceEditor.value : editor.innerHTML;
    const text = (isSourceMode ? sourceEditor.value : editor.innerText).trim();
    const words = text ? text.split(/\s+/).length : 0;
    const docs = getSavedDocs();
    docs.unshift({
        id: String(Date.now()),
        name,
        html,
        words,
        updatedAt: new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }),
    });
    setSavedDocs(docs);
    showToast(`Zapisano lokalnie: "${name}"`);
    openLocalSavesModal();
}

function loadSavedDoc(id) {
    const doc = getSavedDocs().find((d) => d.id === id);
    if (!doc) return;
    editor.innerHTML = doc.html;
    if (isSourceMode) {
        sourceEditor.value = formatHtmlSource(doc.html);
    }
    lucide.createIcons();
    updateCounts();
    saveToLocalStorage(true);
    closeModal();
    showToast(`Wczytano: "${doc.name}"`);
}

function overwriteSavedDoc(id) {
    const docs = getSavedDocs();
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    const html = isSourceMode ? sourceEditor.value : editor.innerHTML;
    const text = (isSourceMode ? sourceEditor.value : editor.innerText).trim();
    doc.html = html;
    doc.words = text ? text.split(/\s+/).length : 0;
    doc.updatedAt = new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' });
    setSavedDocs(docs);
    showToast(`Nadpisano: "${doc.name}"`);
    openLocalSavesModal();
}

function deleteSavedDoc(id) {
    const docs = getSavedDocs().filter((d) => d.id !== id);
    setSavedDocs(docs);
    showToast('Usunięto zapis lokalny');
    openLocalSavesModal();
}

function openShortcutsModal() {
    openModal(
        'Skróty klawiszowe i Markdown',
        `<div style="display:flex; flex-direction:column; gap:0.375rem; font-size:0.875rem;">
           <div class="shortcut-row"><span>Menu wstawiania bloków</span><kbd>/</kbd></div>
           <div class="shortcut-row"><span>Nagłówek 1 / 2 / 3</span><kbd># + Spacja</kbd></div>
           <div class="shortcut-row"><span>Lista punktowana</span><kbd>- + Spacja</kbd></div>
           <div class="shortcut-row"><span>Cytat blokowy</span><kbd>&gt; + Spacja</kbd></div>
           <div class="shortcut-row"><span>Pogrubienie / Kursywa / Podkreślenie</span><kbd>Ctrl + B / I / U</kbd></div>
           <div class="shortcut-row"><span>Znajdź i zamień</span><kbd>Ctrl + F</kbd></div>
           <div class="shortcut-row"><span>Wcięcie bloku</span><kbd>Tab / Shift+Tab</kbd></div>
         </div>`,
        `<button type="button" onclick="closeModal()" class="btn-primary">Zamknij</button>`
    );
}

let toastTimeout;
function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.add('hidden'), 2600);
}