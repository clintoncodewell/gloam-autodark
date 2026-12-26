// A site styled only by adopted sheets that swaps in a brand new <head>, then edits the sheet it kept.
const s = new CSSStyleSheet(); s.replaceSync(`body{margin:0;background:#fff;color:#111;font:16px/1.5 sans-serif}
header{background:#1d70b8;color:#fff;padding:16px}
main{padding:24px}
.note{color:#6b6b6b}
.card{background:#f3f2f1;border:1px solid #b1b4b6;padding:16px}
.tok{background:var(--tok);color:#111;padding:16px}
`); document.adoptedStyleSheets = [s];
document.documentElement.style.setProperty('--tok', '#ffffff');
document.getElementById('inl').style.cssText = 'background:#fff;color:#111';
setTimeout(() => { const h = document.createElement('head'); h.innerHTML = '<meta charset="utf-8"><title>Next page</title>'; document.head.replaceWith(h); }, 1500);
setTimeout(() => { s.replaceSync([...s.cssRules].map((r) => r.cssText).join('\n') + '.card{background:#fff3bf;color:#222}.late{background:#ffffff;color:#222;padding:16px}'); }, 2200);
