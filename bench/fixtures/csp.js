// What single-page apps do: replace the document's sheet list, then rebuild <head>.
setTimeout(() => { const s = new CSSStyleSheet(); s.replaceSync('.late{background:#fff;color:#111;padding:16px}'); document.adoptedStyleSheets = [s]; }, 900);
setTimeout(() => { const kept = [...document.head.childNodes]; document.head.replaceChildren(); setTimeout(() => document.head.append(...kept), 50); }, 1500);
