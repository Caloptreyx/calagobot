import { escapeHtml } from './layout.js';
import { renderLegalDocument } from './site.js';

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label: string, url: string) => {
      const href = /^https?:\/\//i.test(url) ? url : '#';
      return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
}

// Only the Markdown subset used by terms/TOS.md and terms/PRIVACY.md.
export function renderLegalPage(options: {
  title: string;
  path: '/terms' | '/privacy';
  markdown: string;
}): string {
  const lines = options.markdown.split(/\r?\n/);
  const body: string[] = [];
  const contents: string[] = [];
  let list: 'ol' | 'ul' | undefined;

  function closeList() {
    if (list) body.push(`</${list}>`);
    list = undefined;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const item = line.match(/^(\d+\.|-)\s+(.+)$/);
    if (item) {
      const tag = item[1] === '-' ? 'ul' : 'ol';
      if (list !== tag) {
        closeList();
        list = tag;
        body.push(`<${tag}>`);
      }
      body.push(`<li>${inline(item[2]!)}`);
      const bullets: string[] = [];
      while (/^\s{2,}-\s+/.test(lines[i + 1] ?? '')) {
        bullets.push(`<li>${inline(lines[++i]!.replace(/^\s+-\s+/, ''))}</li>`);
      }
      if (bullets.length) body.push(`<ul>${bullets.join('')}</ul>`);
      body.push('</li>');
      continue;
    }

    closeList();
    if (!line || line.startsWith('# ')) continue;
    if (line.startsWith('## ')) {
      const id = `section-${contents.length + 1}`;
      const heading = line.slice(3);
      contents.push(`<li><a href="#${id}">${escapeHtml(heading)}</a></li>`);
      body.push(`<h2 id="${id}">${inline(heading)}</h2>`);
    } else if (line.startsWith('### ')) {
      body.push(`<h3>${inline(line.slice(4))}</h3>`);
    } else if (/^---+$/.test(line)) {
      body.push('<hr>');
    } else {
      body.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return renderLegalDocument(escapeHtml(options.title), options.path, body.join('\n'), contents.join('\n'));
}
