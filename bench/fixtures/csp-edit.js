// A theme switch that edits the sheet list in place instead of assigning a new one.
document.getElementById('inl').style.cssText = 'background:#fff;color:#111';
setTimeout(() => { const s = new CSSStyleSheet(); s.replaceSync('.late{background:#fff;color:#111;padding:16px}'); document.adoptedStyleSheets.length = 0; document.adoptedStyleSheets.push(s); }, 900);
