// A client-side navigation that swaps in a brand new <head> holding only the site's own nodes.
document.getElementById('inl').style.cssText = 'background:#fff;color:#111';
setTimeout(() => { const h = document.createElement('head'); h.innerHTML = '<meta charset="utf-8"><title>Next page</title><link rel="stylesheet" href="csp.css">'; document.head.replaceWith(h); }, 900);
