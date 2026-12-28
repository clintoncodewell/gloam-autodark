"""Writes the static fixtures (run once; output is committed)."""
import base64, os, struct, zlib
here = os.path.dirname(os.path.abspath(__file__))
def w(name, data):
    open(os.path.join(here, name), "wb").write(data.encode() if isinstance(data, str) else data)
def page(body, css="", head=""):
    return "<!doctype html><html><head><meta charset=utf-8><title>fixture</title><style>body{font:16px sans-serif;margin:24px}%s</style>%s</head><body>%s</body></html>" % (css, head, body)
para = "<p>The quick brown fox jumps over the lazy dog. <a href=#>A link</a> and <span style='color:#666'>muted grey text</span>.</p>"

# transparent PNG with a black ring (logo)
def png(n):
    raw = b""
    for y in range(n):
        raw += b"\0"
        for x in range(n):
            d = ((x - n / 2) ** 2 + (y - n / 2) ** 2) ** .5
            raw += bytes([0, 0, 0, 255 if n * .25 < d < n * .45 else 0])
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
w("logo.png", png(96))

star = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 2l3 7h7l-5.5 4.5L18.5 21 12 17l-6.5 4 2-7.5L2 9h7z'/></svg>"
uri = "data:image/svg+xml;base64," + base64.b64encode(star.encode()).decode()
icon = lambda fill: "<svg width=32 height=32 viewBox='0 0 24 24'><path fill='%s' d='M3 3h18v18H3zM7 7v10h10V7z'/></svg>" % fill
w("controls.html", page(
    "<h1>Controls and icons</h1>" + para +
    "<p><label><input type=checkbox> off</label> <label><input type=checkbox checked> on</label> <label><input type=radio name=r> off</label> <label><input type=radio name=r checked> on</label> <input placeholder=placeholder> <button>Button</button> <select><option>Select</option></select></p>" +
    "<p>mask stars <span class=mask></span><span class=mask></span><span class=mask></span></p><p>background stars <span class=bg></span><span class=bg></span><span class=bg></span></p>" +
    "<p>inline stars " + star.replace("<svg ", "<svg width=32 height=32 ") * 3 + "</p>" +
    "<p>currentColor " + icon("currentColor") + " hard-coded #000 " + icon("#000") + " default fill " + star.replace("<svg ", "<svg width=32 height=32 ") + "</p>" +
    "<p>transparent black PNG <img src=logo.png width=96 height=96 alt=logo></p>",
    ".mask,.bg{display:inline-block;width:32px;height:32px}.mask{background:#222;-webkit-mask:url(\"%s\") center/contain no-repeat}.bg{background:url(\"%s\") center/contain no-repeat}" % (uri, uri)))

w("owndark.html", page("<h1>Own dark theme (prefers-color-scheme)</h1>" + para * 8 + "<div class=card>Card</div>",
    ":root{color-scheme:light dark;--bg:#fff;--fg:#111;--card:#eee}@media(prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--card:#161b22}a{color:#58a6ff}span{color:#8b949e!important}}body{background:var(--bg);color:var(--fg)}.card{background:var(--card);padding:40px}"))
w("alwaysdark.html", page("<h1>Always dark</h1>" + para.replace("#666", "#999") * 8 + "<div class=card>Card</div>",
    "body{background:#121212;color:#ddd}a{color:#8ab4f8}.card{background:#1e1e1e;padding:40px}"))
w("jstheme.html", page("<h1>Theme class added after load</h1>" + para * 8 + "<div class=card>Card</div>",
    "body{background:#fff;color:#111}.card{background:#eee;padding:40px}html.dark body{background:#15171a;color:#ddd}html.dark .card{background:#22252a}html.dark a{color:#8ab4f8}html.dark span{color:#999!important}",
    "<script>addEventListener('load',()=>setTimeout(()=>document.documentElement.classList.add('dark'),500))</script>"))
w("filterdark.html", page("<h1>Turned dark by a filter after load, every colour as it was</h1>" + para * 8 + "<div class=card>Card</div>",
    "html{background:#fff}body{background:#fff;color:#111}.card{background:#eee;padding:40px}html.x1{filter:invert(1) hue-rotate(180deg)}",
    "<script>addEventListener('load',()=>setTimeout(()=>document.documentElement.classList.add('x1'),500))</script>"))
w("lateframe.html", page("<h1>Frames: shown from the start, unhidden later, grown later, added later</h1><iframe src=controls.html></iframe><iframe id=a src=controls.html style='display:none'></iframe><iframe id=b src=controls.html style='width:0;height:0'></iframe>"
    "<script>addEventListener('load',()=>setTimeout(()=>{a.style.display='';b.style.cssText='';const f=document.createElement('iframe');f.src='controls.html';document.body.append(f)},700))</script>",
    "body{background:#fff;color:#111}iframe{width:45%;height:260px;border:1px solid #999;margin:4px}"))
w("rows.html", page("<h1>5,000 rows over 3 s</h1><table><tbody id=t></tbody></table><script>let n=0;const t0=performance.now();(function add(){const due=Math.min(5000,Math.ceil((performance.now()-t0)/3000*5000));let h='';for(;n<due;n++)h+=`<tr class='r${n%2}'><td>${n}</td><td style='color:#333'>Row number ${n}</td><td><span class=tag>tag</span></td><td>${(n*7.3).toFixed(2)}</td></tr>`;t.insertAdjacentHTML('beforeend',h);if(n<5000)requestAnimationFrame(add);else document.title='done'})()</script>",
    "body{background:#fff;color:#111}td{border:1px solid #ddd;padding:2px 12px}.r0{background:#f6f8fa}.tag{background:#def;color:#036;border-radius:4px;padding:0 4px}"))
w("shadow.html", page("<h1>Shadow DOM</h1>" + "<x-card></x-card>" * 12 + """<script>
const sheet=new CSSStyleSheet();sheet.replaceSync(':host{display:block;margin:8px}div{background:#fff;color:#222;border:1px solid #ccc;padding:12px}b{color:#0645ad}');
customElements.define('x-card',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.adoptedStyleSheets=[sheet];r.innerHTML='<div><b>Component title</b> body text inside a shadow root</div>'}})</script>""", "body{background:#fff;color:#111}"))
w("slow.css", "body{background:#fff;color:#111;font:16px sans-serif;margin:24px}.hero{background:#f4f4f4;padding:120px}")
