/*
 Plugin name: Rich text editor
 Description: Format Markdown directly in Bear's dashboard, with live styling and keyboard shortcuts.
 Author: Herman Martinus
 Author URI: https://herman.bearblog.dev
*/

(function() {
    'use strict';

    function init() {
        const field = document.querySelector('form.post-form textarea#body_content, form.post-form textarea#id_nav');
        if (!field || field.disabled || field.readOnly || field.hidden || field.closest('.bear-writer')
            || getComputedStyle(field).display === 'none') return;

        const nav = field.id === 'id_nav';
        const mac = /Mac|iPhone|iPad/.test(navigator.platform);
        const editor = document.createElement('div');
        editor.className = 'bear-writer';
        const bar = document.createElement('div');
        bar.className = 'bw-tools';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Markdown formatting');

        // Apply one edit through the browser so undo, spellcheck and Bear's draft listener still work.
        function replace(start, end, text, from = text.length, to = from) {
            field.focus({preventScroll: true});
            field.setSelectionRange(start, end);
            if (!text && start === end) return;
            // Deleting with insertText('') also removes the preceding newline in WebKit.
            // Native editing can extend a range to a whole grapheme when it cuts through an emoji.
            const partial = /[\p{Mark}\u200d\udc00-\udfff]/u;
            const splitsCharacter = partial.test(field.value[start]) || partial.test(field.value[end]);
            if (splitsCharacter || !document.execCommand || !document.execCommand(text ? 'insertText' : 'delete', false, text)) {
                field.setRangeText(text, start, end, 'end');
                field.dispatchEvent(new Event('input', {bubbles: true}));
            }
            field.setSelectionRange(start + from, start + to);
            updateTools();
        }

        function selection() {
            const {value, selectionStart: start, selectionEnd: end} = field;
            const text = value.slice(start, end);
            if (!text.trim()) return {start, end: start, text: ''};
            return {
                start: end - text.trimStart().length,
                end: start + text.trimEnd().length,
                text: text.trim()
            };
        }

        function lines() {
            const {value, selectionStart: a, selectionEnd: b} = field;
            const start = a ? value.lastIndexOf('\n', a - 1) + 1 : 0;
            // Selecting down to column zero should leave that line alone.
            const newline = value.indexOf('\n', b > a && value[b - 1] === '\n' ? b - 1 : b);
            const end = newline < 0 ? value.length : newline;
            return {start, end, text: value.slice(start, end)};
        }

        const marks = {bold: '**', italic: '*', strike: '~~', highlight: '==', code: '`'};
        function wrapped(text, mark) {
            if (!text.startsWith(mark) || !text.endsWith(mark) || text.length < mark.length * 2) return false;
            const inner = text.slice(mark.length, -mark.length);
            if (inner.includes(mark) && !inner.startsWith(mark)) return false;
            return mark !== '*' || !text.startsWith('**') || text.startsWith('***');
        }

        function outside(start, end, mark) {
            const value = field.value;
            const n = mark === '*' ? 3 : mark.length;
            const left = value.slice(Math.max(0, start - n), start);
            const right = value.slice(end, end + n);
            return left.endsWith(mark) && right.startsWith(mark)
                && (mark !== '*' || !left.endsWith('**') || left.endsWith('***'));
        }

        function backticks(text, minimum) {
            let length = minimum;
            for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
            return marks.code.repeat(length);
        }

        function inline(name) {
            const {start, end, text} = selection();
            const mark = name === 'code' ? text.match(/^`+/)?.[0] || marks.code : marks[name];
            const size = mark.length;
            if (/\n[ \t]*\n/.test(text)) {
                // Markdown emphasis cannot span separate paragraphs.
                const parts = text.split(/(\n[ \t]*\n)/);
                const remove = parts.every(part => !part.trim() || wrapped(part.trim(), mark));
                const result = parts.map(part => {
                    const content = part.trim();
                    if (!content) return part;
                    const formatted = remove ? content.slice(size, -size) : mark + content + mark;
                    return part.replace(content, () => formatted);
                }).join('');
                replace(start, end, result, 0, result.length);
                return;
            }
            const delimiter = name === 'code' ? backticks(text, 1) : mark;
            const padding = name === 'code' && (text.startsWith('`') || text.endsWith('`')) ? ' ' : '';
            const left = delimiter + padding;
            const right = padding + delimiter;
            const surrounded = padding
                ? start >= left.length && field.value.startsWith(left, start - left.length) && field.value.startsWith(right, end)
                : outside(start, end, delimiter);
            if (surrounded) {
                replace(start - left.length, end + right.length, text, 0, text.length);
            } else if (!text && start >= size && field.value.startsWith(mark, end) &&
                field.value.lastIndexOf(mark, start - size) > field.value.lastIndexOf('\n', start - 1)) {
                // A second shortcut after typing exits the span without inserting another placeholder.
                field.focus({preventScroll: true});
                field.setSelectionRange(end + size, end + size);
                updateTools();
            } else if (wrapped(text, mark)) {
                const body = text.slice(size, -size);
                const unwrapped = name === 'code' && body.startsWith(' ') && body.endsWith(' ') ? body.slice(1, -1) : body;
                replace(start, end, unwrapped, 0, unwrapped.length);
            } else {
                const body = text.trim() ? text : name;
                replace(start, end, left + body + right, left.length, left.length + body.length);
            }
        }

        const heading = /^#{1,6}(?=[ \t]|$)[ \t]*/;
        const list = /^([-+*]|\d{1,9}[.)])([ \t]+)(\[[ xX]\][ \t]+)?/;
        const quote = /^> ?/;
        function prefix(line) {
            const item = line.match(list);
            if (item) return {type: item[3] ? 'tasks' : item[1].length > 1 ? 'numbers' : 'bullets', token: item[0]};
            const token = line.match(heading)?.[0] || '';
            return {type: token.trim().length, token};
        }

        function block(type) {
            const {start, end, text} = lines();
            const rows = text.split('\n');
            const remove = text.trim() && rows.every(row => !row.trim() || (type === 'quote'
                ? quote.test(row.trimStart()) : prefix(row.trimStart()).type === type));
            let number = 0;
            const result = rows.map(row => {
                if (rows.length > 1 && !row.trim()) return row;
                const content = row.trimStart();
                const indent = row.slice(0, row.length - content.length);
                if (type === 'quote') {
                    if (remove) return indent + content.replace(quote, '');
                    return quote.test(content) ? row : indent + '> ' + content;
                }
                const {token, type: old} = prefix(content);
                if (!remove && type === 'tasks' && old === type) return row;
                const marker = remove || !type ? '' : type === 'numbers' ? ++number + '. ' :
                    type === 'tasks' ? '- [ ] ' : type === 'bullets' ? '- ' : '#'.repeat(type) + ' ';
                return indent + marker + content.slice(token.length);
            }).join('\n');
            if (field.selectionStart !== field.selectionEnd) {
                replace(start, end, result, 0, result.length);
            } else {
                const offset = field.selectionStart - start + result.length - text.length;
                replace(start, end, result, Math.max(0, offset));
            }
        }

        function code() {
            const {start, end, text} = lines();
            const wholeLine = field.selectionStart === start && field.selectionEnd >= end;
            if (field.selectionStart !== field.selectionEnd && (wholeLine || text.includes('\n'))) {
                codeBlock();
            } else {
                inline('code');
            }
        }

        function codeBlock() {
            const {start, end, text} = lines();
            const value = field.value;
            // Remove fences only when they occupy complete lines around the selection.
            function unwrap(from, to) {
                const rows = value.slice(from, to).split('\n');
                if (rows.length < 2) return false;
                const fence = nextFence(rows.shift(), '');
                if (!fence || nextFence(rows.pop(), fence) || inFence(value.slice(0, from))) return false;
                if (rows.some(row => !nextFence(row, fence))) return false;
                const body = rows.join('\n');
                replace(from, to, body, 0, body.length);
                return true;
            }
            if (unwrap(start, end)) return;
            if (start && end < value.length) {
                const from = start > 1 ? value.lastIndexOf('\n', start - 2) + 1 : 0;
                // The selected code itself may end in a newline before the closing fence.
                const after = value.indexOf('\n', Math.max(end, field.selectionEnd) + 1);
                if (unwrap(from, after < 0 ? value.length : after)) return;
            }
            const fence = backticks(text, 3);
            const body = text || (field.selectionStart === field.selectionEnd ? 'code' : '');
            const offset = fence.length + 1;
            replace(start, end, fence + '\n' + body + '\n' + fence, offset, offset + (body.length || 1));
        }

        function divider() {
            const at = field.selectionEnd;
            const before = field.value.slice(Math.max(0, at - 2), at);
            const gap = !at || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
            replace(at, at, gap + '---\n\n');
        }

        function continueList(event) {
            const pos = field.selectionStart;
            if (pos !== field.selectionEnd || !pos) return;
            const {start, end, text} = lines();
            const indent = text.match(/^[ \t]*/)[0];
            const item = text.slice(indent.length).match(list);
            if (!item || pos < start + indent.length + item[0].length || inFence(field.value.slice(0, start))) return;
            event.preventDefault();
            if (!text.slice(indent.length + item[0].length).trim()) {
                // Bear treats a single newline as a continuation of the preceding list item.
                replace(start, end, start > 1 && field.value[start - 2] !== '\n' ? '\n' : '');
                return;
            }
            const marker = item[1].replace(/^\d+/, n => Number(n) + 1);
            replace(pos, pos, '\n' + indent + marker + item[2] + (item[3] ? '[ ] ' : ''));
        }

        function dialog(title) {
            const {selectionStart, selectionEnd, selectionDirection} = field;
            const box = document.createElement('dialog');
            box.className = 'bw-dialog';
            box.setAttribute('aria-label', title);
            const heading = document.createElement('strong');
            heading.textContent = title;
            box.append(heading);
            document.body.append(box);
            box.addEventListener('close', () => box.remove());
            // Bear listens for Save on document. Don't submit the post from a dialog.
            box.addEventListener('keydown', event => {
                if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') event.preventDefault();
                event.stopPropagation();
            });
            // Some browsers reset a textarea's selection when a modal returns focus.
            function close() {
                box.close();
                field.focus({preventScroll: true});
                field.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
            }
            box.oncancel = event => {
                event.preventDefault();
                close();
            };
            return {box, close};
        }

        function insertLink() {
            const {start, end, text} = selection();
            const original = field.value;
            const urlSelected = /^(?:https?:\/\/|\/)\S+$/i.test(text);
            const {box, close} = dialog('Insert link');
            const form = document.createElement('form');
            form.innerHTML = '<label>Link text<input name="label"></label>' +
                '<label>URL<input name="url" required placeholder="https://" inputmode="url" spellcheck="false"></label>' +
                '<div><button type="button">Cancel</button> <button type="submit">Insert</button></div>';
            const {label, url} = form.elements;
            const display = urlSelected ? '' : text.replace(/\n/g, ' ');
            label.value = display;
            url.value = urlSelected ? text : '';
            form.querySelector('button').onclick = close;
            form.onsubmit = event => {
                event.preventDefault();
                const dest = url.value.trim();
                if (!dest || (/^[a-z][\w+.-]*:/i.test(dest) && !/^(https?|mailto|tel|ftp):/i.test(dest))) {
                    url.setCustomValidity('Enter a web address or a relative path.');
                    url.reportValidity();
                    return;
                }
                // An upload can finish while this dialog is open. Only replace an unchanged range.
                let offset = 0;
                if (field.value !== original && !field.value.startsWith(original.slice(0, end))) {
                    if (!field.value.endsWith(original.slice(start))) {
                        url.setCustomValidity('The draft changed. Cancel and select the link text again.');
                        url.reportValidity();
                        return;
                    }
                    offset = field.value.length - original.length;
                }
                const target = dest.replace(/[\s()<>"\\]/g, c => encodeURIComponent(c).replace('(', '%28').replace(')', '%29'));
                const caption = (label.value === display && !urlSelected ? text : label.value) || dest;
                box.close();
                replace(start + offset, end + offset, '[' + caption.replace(/[[\]\\]/g, '\\$&') + '](' + target + ')');
            };
            url.oninput = () => url.setCustomValidity('');
            (urlSelected ? label : url).autofocus = true;
            box.append(form);
            box.showModal();
        }

        // Reuse Bear's upload and preview handlers and the current blog's own links.
        const footer = document.getElementById('upload-image')?.closest('.helptext.sticky');
        const actions = {
            image: footer?.querySelector('#upload-image'),
            media: footer?.querySelector('a[href$="/dashboard/media/"]'),
            preview: footer?.querySelector('#preview'),
            cheatsheet: footer?.querySelector('a[href*="/markdown-cheatsheet/"]')
        };

        // Define commands once for the toolbar and shortcut guide.
        const tools = [
            ['bold', 'Bold', 'B', 'M6 4h7a4 4 0 0 1 0 8H6m2-8v16m-2 0h8a4 4 0 0 0 0-8H8'],
            ['italic', 'Italic', 'I', 'M10 4h9M5 20h9M15 4 9 20'],
            ['strike', 'Strikethrough', 'Shift+X', 'M18 7c-1-5-12-5-12 1 0 2 2 3 6 4s6 2 6 4c0 6-11 6-12 1M3 12h18'],
            ['highlight', 'Highlight', 'Shift+H', 'm5 14 9-11 7 6-9 11zM7 16l-3 4h8M2 21h10'],
            ['code', 'Code', 'E', 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16'],
            ['fence', 'Code block', 'Shift+E', 'M3 4h18v16H3zM10 9l-3 3 3 3m4-6 3 3-3 3'],
            ['divider', 'Horizontal rule', '', 'M3 12h18M8 5h8M8 19h8'],
            ['bullets', 'Bulleted list', 'Shift+8', 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1'],
            ['numbers', 'Numbered list', 'Shift+7', 'M10 6h11M10 12h11M10 18h11M3 5l2-1v6m-2 5a2 2 0 1 1 3 2l-3 3h4'],
            ['tasks', 'Checklist', 'Shift+9', 'm2 6 2 2 4-5m-6 14 2 2 4-5M11 6h10m-10 11h10'],
            ['quote', 'Block quote', 'Shift+.', 'M4 6h6v6c0 4-2 6-5 7l3-7H4zM14 6h6v6c0 4-2 6-5 7l3-7h-4z'],
            ['link', 'Insert link', 'K', 'm9 15 6-6M8 10l-3 3a4.25 4.25 0 0 0 6 6l3-3m2-2 3-3a4.25 4.25 0 0 0-6-6l-3 3'],
            ['image', 'Insert media', 'Alt+I', 'M3 4h18v16H3zM3 17l5-5 4 4 4-5 5 5M10 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0'],
            ['media', 'Media manager', '', 'M2 19V5h8l2 3h10v11zM2 10h20'],
            ['preview', 'Preview', '', 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
            ['style', 'Show formatting', '', ''],
            ['cheatsheet', 'Markdown cheatsheet', '', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
            ['help', 'Keyboard shortcuts', '/', 'M2 5h20v14H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8']
        ].filter(([name]) => nav
            ? ['bold', 'italic', 'strike', 'code', 'link', 'style', 'help'].includes(name)
            : !(name in actions) || actions[name]);

        const buttons = {};
        const shortcuts = {};
        const shortcut = key => mac ? '⌘' + key.replace('Shift+', '⇧').replace('Alt+', '⌥') : 'Ctrl+' + key;
        const format = document.createElement('select');
        if (!nav) {
            format.setAttribute('aria-label', 'Paragraph style');
            format.title = 'Paragraph style (' + shortcut('Alt+0–6') + ')';
            for (let i = 0; i <= 6; i++) {
                format.add(new Option(i ? 'Heading ' + i : 'Paragraph', i));
                shortcuts['Alt+' + i] = () => block(i);
            }
            format.onchange = () => block(Number(format.value));
            const picker = document.createElement('span');
            picker.className = 'bw-format';
            picker.append(format);
            bar.append(picker);
        }

        function showHelp() {
            const {box, close} = dialog('Keyboard shortcuts');
            const actions = tools.map(([, label, key]) => [label, key]).filter(([, key]) => key);
            if (!nav) actions.push(['Paragraph', 'Alt+0'], ['Headings', 'Alt+1–6']);
            for (const [label, key] of actions) {
                const row = document.createElement('div');
                const keys = document.createElement('kbd');
                keys.textContent = shortcut(key);
                row.append(label, keys);
                box.append(row);
            }
            const button = document.createElement('button');
            button.textContent = 'Close';
            button.onclick = close;
            box.append(button);
            box.showModal();
        }

        const commands = {
            link: insertLink,
            image: () => actions.image.click(),
            preview: () => actions.preview.click(),
            code,
            fence: codeBlock,
            divider,
            style: () => {
                styled = !styled;
                paint();
                field.focus({preventScroll: true});
            },
            help: showHelp
        };
        for (const [name, label, key, path] of tools) {
            const link = actions[name]?.href;
            const button = document.createElement(link ? 'a' : 'button');
            if (link) {
                button.href = link;
                button.target = '_blank';
                button.rel = 'noopener';
            } else {
                button.type = 'button';
                button.onclick = commands[name] || (() => marks[name] ? inline(name) : block(name));
            }
            button.dataset.tool = name;
            button.setAttribute('aria-label', label);
            button.title = label + (key ? ' (' + shortcut(key) + ')' : '');
            button.innerHTML = path ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>' : 'Aa';
            button.onmousedown = event => event.preventDefault();
            if (key) {
                shortcuts[key] = button.onclick;
                button.setAttribute('aria-keyshortcuts', (mac ? 'Meta+' : 'Control+') + key);
            }
            bar.append(button);
            buttons[name] = button;
        }

        field.addEventListener('keydown', event => {
            if (event.defaultPrevented || event.isComposing || event.getModifierState('AltGraph')) return;
            if (!event.metaKey && !event.ctrlKey) {
                if (!nav && event.key === 'Enter' && !event.shiftKey && !event.altKey) continueList(event);
                return;
            }
            const key = event.code.startsWith('Digit') ? event.code.slice(5) :
                event.code === 'Period' ? '.' : event.altKey && event.code === 'KeyI' ? 'I' : event.key.toUpperCase();
            const action = shortcuts[(event.shiftKey ? 'Shift+' : '') + (event.altKey ? 'Alt+' : '') + key];
            if (action) {
                event.preventDefault();
                action();
            }
        });

        function updateTools() {
            if (!nav) {
                const line = lines().text.trimStart();
                const {type} = prefix(line);
                format.value = typeof type === 'number' ? type : 0;
                for (const name of ['bullets', 'numbers', 'tasks', 'quote']) {
                    buttons[name].setAttribute('aria-pressed', name === 'quote' ? quote.test(line) : type === name);
                }
            }
            const {start, end, text} = selection();
            for (const [name, mark] of Object.entries(marks)) {
                buttons[name]?.setAttribute('aria-pressed', wrapped(text, mark) || outside(start, end, mark));
            }
        }

        // Keep the source visible, including all Markdown delimiters. Only the ink changes.
        const mirror = document.createElement('pre');
        mirror.setAttribute('aria-hidden', 'true');
        const fencePattern = /^ {0,3}(`{3,}|~{3,})(.*)$/;
        function nextFence(line, fence) {
            const match = line.match(fencePattern);
            if (!match) return fence;
            if (!fence) return match[1][0] === '`' && match[2].includes('`') ? '' : match[1];
            return match[1].startsWith(fence) && !match[2].trim() ? '' : fence;
        }

        function inFence(source) {
            let fence = '';
            for (const match of source.matchAll(/^ {0,3}(?:`{3,}|~{3,}).*$/gm)) {
                fence = nextFence(match[0], fence);
            }
            return !!fence;
        }

        const htmlTag = /&lt;\/?[A-Za-z][\w-]*(?:\s(?:[^>"']|"[^"]*"|'[^']*')*)?\/?>/g;
        // The closing run of backticks must be exactly as long as the opening run.
        const markdown = /(?<!`)(`+)(?!`).*?[^`]\1(?!`)|(!?\[[^\]]*\]\([^)]+\))|(\*\*\*[^*]+\*\*\*)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*]+\*|\b_[^_]+_\b)|(~~[^~]+~~)|(==[^=]+==)/;
        const tokens = new RegExp(htmlTag.source + '|' + markdown.source, 'g');
        const classes = ['code', 'link', 'both', 'bold', 'italic', 'strike', 'highlight'];
        const span = (name, text) => '<span class="bw-' + name + '">' + text + '</span>';
        const highlightTags = text => text.replace(htmlTag, tag => span('html', tag));
        function highlight(raw, code) {
            const line = raw.replace(/&/g, '&amp;').replace(/</g, '&lt;');
            if (line.length > 2000) return line;
            if (code) return highlightTags(line);
            const marker = line.match(/^\s*(?:#{1,6}\s+|(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|> ?|---$)/)?.[0] || '';
            const body = line.slice(marker.length).replace(tokens, (match, ...groups) => {
                if (match.startsWith('&lt;')) return span('html', match);
                return span(classes[groups.findIndex(Boolean)], highlightTags(match));
            });
            if (!marker) return body;
            return span('marker', marker) + (marker.includes('#') ? span('bold', body) : body);
        }

        let styled = true;
        const rendered = [];
        function syncScroll() {
            if (!editor.classList.contains('bw-styled')) return;
            mirror.scrollTop = field.scrollTop;
            mirror.scrollLeft = field.scrollLeft;
        }

        // Removing a DOM node ends Chromium's typing undo group, even outside the textarea.
        // When the markup still matches, edit the mirror's text nodes in place.
        function updateText(current, next) {
            if (current.nodeType !== next.nodeType || current.className !== next.className ||
                current.childNodes.length !== next.childNodes.length) return false;
            if (current.nodeType === Node.TEXT_NODE) {
                if (current.data !== next.data) current.data = next.data;
                return true;
            }
            return Array.from(next.childNodes).every((child, i) => updateText(current.childNodes[i], child));
        }

        function paint() {
            // Very large documents stay native. A formatting command still edits just the selection.
            const rows = field.textLength <= 50000 ? field.value.split('\n') : null;
            const available = rows && rows.length <= 3000;
            const enabled = !!(styled && available);
            editor.classList.toggle('bw-styled', enabled);
            buttons.style.setAttribute('aria-pressed', enabled);
            buttons.style.disabled = !available;
            if (!enabled) return;

            // Keep unchanged lines and their layout, even when lines are inserted above them.
            let first = 0;
            while (first < rows.length && rows[first] === rendered[first]?.text) first++;
            let tail = 0;
            while (tail < rows.length - first && tail < rendered.length - first &&
                rows[rows.length - 1 - tail] === rendered[rendered.length - 1 - tail].text) tail++;
            let fence = rendered[first - 1]?.fence || '';
            const changed = [];
            for (let i = first; i < rows.length; i++) {
                if (i === rows.length - tail) {
                    if (fence === (rendered[rendered.length - tail - 1]?.fence || '')) break;
                    tail--; // A changed fence can affect the styling of subsequent lines.
                }
                const text = rows[i];
                const before = fence;
                fence = nextFence(text, fence);
                const node = document.createElement('span');
                if (before || fence) {
                    node.className = 'bw-fence';
                    if (!before) node.classList.add('bw-open');
                    if (!fence) node.classList.add('bw-close');
                }
                if (text.includes('\0')) node.textContent = text + '\n';
                else node.innerHTML = highlight(text, before || fence) + '\n';
                changed.push({text, fence, node});
            }
            const after = rendered[rendered.length - tail]?.node || null;
            const removed = rendered.splice(first, rendered.length - tail - first, ...changed);
            changed.forEach((row, i) => {
                const previous = removed[i]?.node;
                if (!previous) mirror.insertBefore(row.node, after);
                else if (updateText(previous, row.node)) row.node = previous;
                else previous.replaceWith(row.node);
            });
            for (const {node} of removed.slice(changed.length)) node.remove();
            syncScroll();
        }

        field.before(editor);
        editor.append(bar);
        const page = document.createElement('div');
        page.className = 'bw-page';
        editor.append(page);
        page.append(mirror, field);
        const controls = field.form.querySelector('.sticky-controls');
        if (window.ResizeObserver) {
            const observer = new ResizeObserver(() => {
                if (controls) bar.style.top = controls.offsetHeight + 'px';
                mirror.style.width = field.clientWidth + 'px';
                syncScroll();
            });
            observer.observe(field);
            if (controls) observer.observe(controls);
        }
        function refresh() {
            paint();
            updateTools();
        }

        // Bear restores drafts and inserts uploads by setting .value without an input event.
        const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
        Object.defineProperty(field, 'value', {
            configurable: true,
            get: value.get,
            set(text) {
                value.set.call(this, text);
                refresh();
            }
        });
        field.addEventListener('input', refresh);
        field.form.addEventListener('reset', () => requestAnimationFrame(refresh));
        window.addEventListener('pageshow', refresh);
        field.addEventListener('scroll', syncScroll);
        field.addEventListener('select', updateTools);
        field.addEventListener('click', updateTools);
        field.addEventListener('keyup', event => {
            if (/^(Arrow|End|Home|Page)/.test(event.key)) updateTools();
        });
        addStyles();
        refresh();
        if (!nav && actions.media && actions.cheatsheet) footer.style.display = 'none';
    }

    function addStyles() {
        const style = document.createElement('style');
        style.textContent = `
            .bw-tools {
                display:flex; flex-wrap:wrap; align-items:center; gap:2px;
                padding:5px 7px; background:var(--surface); border-bottom:1px solid var(--border);
                position:sticky; z-index:5; line-height:1;
            }
            .bw-tools [data-tool], .bw-tools select {
                box-sizing:border-box; margin:0; height:32px; border:none; border-radius:3px;
                color:var(--text-color); background:transparent; cursor:pointer;
                font:13px var(--font-secondary);
            }
            .bw-tools [data-tool] { display:grid; place-items:center; width:32px; padding:0; }
            .bw-format { position:relative; margin-right:6px; }
            .bw-format::after {
                content:''; position:absolute; top:41%; right:7px;
                border:solid currentColor; border-width:0 1.5px 1.5px 0; width:5px; height:5px;
                transform:rotate(45deg); pointer-events:none;
            }
            .bw-tools select { appearance:none; width:100%; padding:0 22px 0 6px; background:var(--surface); }
            .bw-tools select:hover, .bw-tools [data-tool]:hover { background:var(--border); }
            .bw-tools [data-tool=bold] svg { stroke-width:3; }
            .bw-tools [data-tool=bullets], .bw-tools [data-tool=link] {
                margin-left:12px; position:relative;
            }
            .bw-tools [data-tool=bullets]::before, .bw-tools [data-tool=link]::before {
                content:''; position:absolute; height:18px; left:-8px; border-left:1px solid var(--border);
            }
            .bw-tools [data-tool=style] { margin-left:auto; font-size:15px; }
            .bw-tools button[aria-pressed=true] {
                color:var(--link-color); background:color-mix(in srgb, var(--link-color) 12%, transparent);
            }
            .bw-tools :focus-visible, .bw-dialog :focus-visible { outline:2px solid var(--link-color); }
            .bw-page { position:relative; background:var(--surface); }
            .bw-page textarea, .bw-page pre {
                font:17px/1.75 Menlo,Consolas,monospace; font-variant-ligatures:none; tab-size:4;
                box-sizing:border-box; width:100%; margin:0; padding:10px; border:0;
                white-space:pre-wrap; overflow-wrap:break-word; letter-spacing:normal;
            }
            .bw-page textarea { display:block; position:relative; resize:vertical; }
            .bw-page pre {
                display:none; position:absolute; inset:0; user-select:none; pointer-events:none;
                overflow:hidden; color:var(--text-color);
            }
            .bw-page pre > span { display:block; }
            @media (forced-colors: none) {
                .bw-styled pre { display:block; }
                .bw-styled textarea { background:transparent; color:transparent; caret-color:var(--text-color); }
                .bw-styled textarea::placeholder { color:var(--muted); }
                .bw-styled textarea::selection { background:color-mix(in srgb, var(--link-color) 30%, transparent); }
            }
            .bw-marker { color:var(--link-color); }
            .bw-link { color:var(--link-color); text-decoration:underline; text-underline-offset:3px; }
            .bw-bold, .bw-both { color:var(--heading-color); font-weight:bold; }
            .bw-italic, .bw-both { font-style:italic; }
            .bw-strike { text-decoration:line-through; color:var(--muted); }
            .bw-code { background:var(--border); color:var(--heading-color); }
            .bw-fence {
                background:#dfe3e8; color:var(--heading-color);
                margin:0 -6px; padding:0 6px;
            }
            .bw-open { border-radius:3px 3px 0 0; color:var(--muted); }
            .bw-close { border-radius:0 0 3px 3px; color:var(--muted); }
            .bw-html { color:#206c40; }
            @media (prefers-color-scheme: dark) {
                .bw-fence { background:#293941; }
                .bw-html { color:#94e6ac; }
            }
            .bw-highlight { background:color-mix(in srgb, var(--accent) 32%, transparent); }
            .bw-dialog {
                width:min(340px, 80vw); padding:18px; color:var(--text-color);
                background:var(--background-color); border:1px solid var(--muted); border-radius:3px;
                font-size:14px;
            }
            .bw-dialog::backdrop { background:rgba(0,0,0,.3); }
            .bw-dialog strong { display:block; font-size:17px; margin-bottom:12px; }
            .bw-dialog label { display:block; margin:10px 0; font-size:13px; }
            .bw-dialog input[name] { box-sizing:border-box; width:100%; margin-top:4px; padding:6px; font-size:16px; }
            .bw-dialog div { display:flex; align-items:center; gap:8px; justify-content:flex-end; }
            .bw-dialog > div { justify-content:space-between; padding:3px 0; }
            .bw-dialog kbd { background:var(--surface); padding:1px 5px; font:14px monospace; }
            .bw-dialog > button { float:right; margin-top:12px; }
            @media (max-width:810px) {
                .bw-tools { gap:0; padding:3px; }
                .bw-tools [data-tool] { width:calc((100% - 1px)/11); min-width:24px; max-width:42px; height:38px; }
                .bw-format { margin:0; width:36%; max-width:112px; }
                .bw-tools select { padding:0 18px 0 3px; font-size:12px; }
                .bw-tools [data-tool=bullets], .bw-tools [data-tool=link] { margin-left:0; }
                .bw-tools button::before { display:none; }
            }
        `;
        document.head.append(style);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, {once: true});
    } else {
        init();
    }
})();
