#!/usr/bin/env python3
"""Runs on the Mac, from the bench directory. usage: runner.py OUT [ext...] [--sites a,b] [--quick] [--looks | --timing] | runner.py OUT --report"""
import json, os, statistics, subprocess, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
HOST = os.path.join(ROOT, "bench-host")
TIMEOUT = 40

class Fixtures(BaseHTTPRequestHandler):
    types = {".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml"}
    def log_message(self, *a): pass
    def do_POST(self):  # policy reports: a dark mode extension should cause as few as possible
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf-8", "replace")
        print("[csp-report]", body[:600], flush=True)
        self.send_response(204); self.end_headers()
    def do_GET(self):
        name = os.path.basename(self.path.split("?")[0])
        path = os.path.join(ROOT, "fixtures", name)
        if (name != "slow.html" and not os.path.isfile(path)) or os.path.splitext(name)[1] not in self.types:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", self.types[os.path.splitext(name)[1]])
        self.send_header("Cache-Control", "no-store")
        policy = "default-src 'self'; style-src 'self'; report-uri /csp-report"
        if name in ("csp.html", "csp-edit.html", "csp-head.html", "csp-swap.html"): self.send_header("Content-Security-Policy", policy)
        if name == "csp-img.html": self.send_header("Content-Security-Policy", "img-src 'self'; report-uri /csp-report")
        if name == "csp-watch.html": self.send_header("Content-Security-Policy-Report-Only", policy)
        self.end_headers()
        try:
            if name == "slow.html":  # head now, body after 400 ms, stylesheet after 800 ms
                self.wfile.write(b"<!doctype html><html><head><meta charset=utf-8><title>slow</title><link rel=stylesheet href=slow.css></head>" + b" " * 2048)
                self.wfile.flush()
                time.sleep(0.4)
                self.wfile.write(b"<body><h1>Slow page</h1>" + b"<p class=hero>Body text arriving late, <a href=#>with a link</a>.</p>" * 6 + b"</body></html>")
            else:
                if name == "slow.css": time.sleep(0.8)
                with open(path, "rb") as f: self.wfile.write(f.read())
        except (BrokenPipeError, ConnectionResetError):
            pass

def load(out, site, ext, mode, rep, port):
    stem = os.path.join(out, "raw", "%s__%s__%s%s" % (site["id"], ext["name"], mode, rep))
    url = site["url"].replace("fixture:", "http://127.0.0.1:%d/" % port)
    job = {"url": url, "mode": mode, "appearance": ext["appearance"], "out": stem + ".json", "frames": site.get("frames", False),
           "extensionPath": os.path.join(ROOT, ext["path"]) if ext.get("path") else None,
           "appliedSelector": ext.get("appliedSelector"), "ranSelector": ext.get("ranSelector"),
           "screenshot": os.path.join(out, "shots", "%s__%s%s.png" % (site["id"], ext["name"], rep)) if mode == "settle" else None}
    with open(stem + ".job.json", "w") as f: json.dump(job, f)
    error = None
    with open(stem + ".log", "w") as log:
        try:
            subprocess.run([HOST, stem + ".job.json"], stdout=log, stderr=log, timeout=TIMEOUT)
        except subprocess.TimeoutExpired:
            error = "timeout %ds" % TIMEOUT
    if not os.path.exists(stem + ".json"):
        with open(stem + ".json", "w") as f: json.dump({"url": url, "mode": mode, "error": error or "crashed (see .log)"}, f)

def read(path):
    try:
        with open(path) as f: return json.load(f)
    except (OSError, ValueError): return None

def med(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None

def spread(xs):
    xs = [x for x in xs if x is not None]
    return {"median": statistics.median(xs), "min": min(xs), "max": max(xs), "n": len(xs)} if xs else None

def report(out):
    meta = read(os.path.join(out, "meta.json"))
    sites, exts = meta["sites"], meta["exts"]
    raw = os.path.join(out, "raw")
    shot = lambda s, e, r="": os.path.join(out, "shots", "%s__%s%s.png" % (s, e, r))
    def diff(a, b):
        if not (os.path.exists(a) and os.path.exists(b)): return None
        p = subprocess.run([HOST, "diff", a, b], capture_output=True, text=True, timeout=60)
        return round(float(p.stdout), 2) if p.returncode == 0 else None
    results = {}
    for s in sites:
        for e in exts:
            sid, en = s["id"], e["name"]
            r = {"errors": []}
            def get(mode, rep=""):
                d = read(os.path.join(raw, "%s__%s__%s%s.json" % (sid, en, mode, rep)))
                if d:
                    for k in ("error", "navError"):
                        if d.get(k): r["errors"].append("%s%s: %s" % (mode, rep, d[k]))
                return d or {}
            st = get("settle")
            page = st.get("page") or {}
            r["contrast"] = st.get("contrast")
            r["leftoverLightPct"] = st.get("leftoverLightPct")
            r["meanLuminance"] = st.get("meanLuminance")
            r["extension"] = st.get("extension")
            r["extensionErrors"] = st.get("extensionErrors")
            r["blockedNewTab"] = st.get("blockedNewTab")
            r["title"] = page.get("title"); r["textLength"] = page.get("textLength")
            if e.get("path") and st:
                r["engine"] = "applied" if page.get("appliedNow") else ("ran-not-applied" if page.get("engineRanMs") is not None else "NOT RUNNING")
            fl = get("flash")
            for k in ("flashMs", "flashMaxLum", "lightMsIncludingSettled", "settledLum", "sampleIntervalMs", "timeline", "commitMs"):
                r[k] = fl.get(k)
            costs = [get("cost", rep) for rep in range(meta["reps"])]
            r["cpuSeconds"] = spread([c.get("cpuSeconds") for c in costs])
            r["peakFootprintMB"] = spread([c.get("peakFootprintMB") for c in costs])
            for k, key in (("dclMs", "dclMs"), ("loadMs", "loadMs"), ("engineAppliedMs", "engineAppliedMs")):
                r[k] = spread([(c.get("page") or {}).get(key) for c in costs])
            r["frames"] = [(c.get("page") or {}).get("frames") for c in costs if (c.get("page") or {}).get("frames")]
            if en != "none":
                r["diffVsNone"] = diff(shot(sid, en), shot(sid, "none"))
            else:
                r["noiseDiff"] = diff(shot(sid, "none"), shot(sid, "none", "-again"))
            results.setdefault(sid, {})[en] = r
    with open(os.path.join(out, "results.json"), "w") as f: json.dump({"meta": meta, "results": results}, f, indent=1)

    f1 = lambda x, d=0: "-" if x is None else "%.*f" % (d, x)
    pct = lambda a, b: 100.0 * a / b if b else None
    lines = ["# Bench %s (reps=%d, %d sites)" % (os.path.basename(out), meta["reps"], len(sites)), "", "## Totals", "",
             "Sites where every config produced data are compared (same set for all).", ""]
    full = [e for e in exts if "settle" in e["modes"]]
    def has(s, e, k): return bool(results[s["id"]][e["name"]].get(k))
    looked = any((results[s["id"]][e["name"]].get("contrast") or {}).get("nodes") is not None for s in sites for e in full)
    # A timing-only run has no contrast data, so compare the sites where every config was timed.
    common = [s for s in sites if (all((results[s["id"]][e["name"]].get("contrast") or {}).get("nodes") is not None for e in full)
                                   if looked else all(has(s, e, k) for e in exts for mode, k in (("cost", "cpuSeconds"), ("flash", "timeline")) if mode in e["modes"]))]
    lines += ["Common sites: %d of %d" % (len(common), len(sites)), "",
              "| config | low% | invis% | left light% | flash ms med/mean | ends light | CPU s | peak MB | DCL ms | load ms | applied ms | own-dark diff | engine off/skipped |",
              "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for e in exts:
        rs = [results[s["id"]][e["name"]] for s in common]
        c = [r["contrast"] for r in rs if r.get("contrast")]
        nodes = sum(x["nodes"] for x in c)
        ll = [r["leftoverLightPct"] for r in rs if r.get("leftoverLightPct") is not None]
        ended = [r for r in rs if r.get("settledLum") is not None]
        fl = [r["flashMs"] for r in ended if r["settledLum"] <= 0.5]
        stays = "%d/%d" % (len(ended) - len(fl), len(ended)) if ended else "-"
        m = lambda k: med([(r.get(k) or {}).get("median") for r in rs])
        own = [results[s["id"]][e["name"]].get("diffVsNone") for s in common if "owndark" in s["tags"]]
        own = [x for x in own if x is not None]
        eng = "-" if not e.get("path") else "%d/%d" % (sum(r.get("engine") == "NOT RUNNING" for r in rs), sum(r.get("engine") == "ran-not-applied" for r in rs))
        lines.append("| %s | %s | %s | %s | %s/%s | %s | %s | %s | %s | %s | %s | %s | %s |" % (
            e["name"], f1(pct(sum(x["low"] for x in c), nodes), 1), f1(pct(sum(x["invisible"] for x in c), nodes), 2),
            f1(statistics.mean(ll) if ll else None, 1), f1(med(fl)), f1(statistics.mean(fl) if fl else None), stays,
            f1(m("cpuSeconds"), 2), f1(m("peakFootprintMB")), f1(m("dclMs")), f1(m("loadMs")), f1(m("engineAppliedMs")),
            f1(statistics.mean(own) if own else None, 1), eng))
    noise = [results[s["id"]]["none"].get("noiseDiff") for s in sites if "none" in results[s["id"]]]
    noise = [x for x in noise if x is not None]
    if noise: lines += ["", "Pixel-diff noise floor (none vs none): median %.1f, max %.1f (0-255)." % (statistics.median(noise), max(noise))]
    iv = [r["sampleIntervalMs"] for s in sites for r in results[s["id"]].values() if r.get("sampleIntervalMs")]
    if iv: lines += ["Flash sampling interval: median %.0f ms, median p95 %.0f ms." % (med([x["median"] for x in iv]), med([x["p95"] for x in iv]))]
    lines += ["", "## Per site", "", "| site | config | low% (n) | invis% | light% | flash ms | CPU s [min-max] | MB | load ms | diff vs none | engine |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for s in sites:
        for e in exts:
            r = results[s["id"]][e["name"]]; c = r.get("contrast") or {}; cpu = r.get("cpuSeconds")
            lines.append("| %s | %s | %s (%s) | %s | %s | %s | %s | %s | %s | %s | %s |" % (
                s["id"], e["name"], f1(pct(c.get("low", 0), c.get("nodes")), 1), c.get("nodes", "-"), f1(pct(c.get("invisible", 0), c.get("nodes")), 1),
                f1(r.get("leftoverLightPct"), 1), "stays light" if (r.get("settledLum") or 0) > 0.5 else f1(r.get("flashMs")),
                "%.2f [%.2f-%.2f]" % (cpu["median"], cpu["min"], cpu["max"]) if cpu else "-",
                f1((r.get("peakFootprintMB") or {}).get("median")), f1((r.get("loadMs") or {}).get("median")),
                f1(r.get("diffVsNone"), 1), r.get("engine", "-")))
    errs = ["- %s / %s: %s" % (s, e, "; ".join(r["errors"])) for s, v in results.items() for e, r in v.items() if r["errors"]]
    lines += ["", "## Errors (%d)" % len(errs), ""] + errs
    with open(os.path.join(out, "summary.md"), "w") as f: f.write("\n".join(lines) + "\n")

def main():
    args = sys.argv[1:]
    out = os.path.abspath(args.pop(0))
    if "--report" in args: return report(out)
    quick, only, names, looks, timing = False, None, [], True, True
    while args:
        a = args.pop(0)
        if a == "--quick": quick = True
        elif a == "--looks": timing = False
        elif a == "--timing": looks = False
        elif a == "--sites": only = args.pop(0).split(",")
        else: names.append(a)
    config = read(os.path.join(ROOT, "extensions.json"))
    known = [e["name"] for e in config]
    bad = [n for n in names if n not in known]
    if bad: sys.exit("unknown extension(s): %s (known: %s)" % (bad, known))
    have = lambda e: not e.get("path") or os.path.isfile(os.path.join(ROOT, e["path"], "manifest.json"))
    if names:
        missing = [e["name"] for e in config if e["name"] in names and not have(e)]
        if missing: sys.exit("extension folder missing: %s" % missing)
    exts = [e for e in config if (e["name"] in names if names else have(e))]
    for e in exts: e["modes"] = e.get("modes", ["settle", "flash", "cost"])
    sites = read(os.path.join(ROOT, "sites.json"))
    if only:
        bad = set(only) - {s["id"] for s in sites}
        if bad: sys.exit("unknown site(s): %s" % sorted(bad))
        sites = [s for s in sites if s["id"] in only]
    reps = 1 if quick else 3
    for d in ("raw", "shots"): os.makedirs(os.path.join(out, d), exist_ok=True)
    with open(os.path.join(out, "meta.json"), "w") as f: json.dump({"sites": sites, "exts": exts, "reps": reps}, f, indent=1)
    server = ThreadingHTTPServer(("127.0.0.1", 0), Fixtures)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    # Looks are not timed, so sites run side by side. Everything timed below runs alone.
    def quiet(limit=20, most=1200):
        """Waits for other work on this Mac to finish: a loaded machine makes engines stall."""
        for _ in range(most // 10):
            if os.getloadavg()[0] < limit: return
            time.sleep(10)
        print("[busy] load %.0f, going ahead anyway" % os.getloadavg()[0], flush=True)
    def settle(site):
        quiet()
        t = time.time()
        for e in exts:
            if "settle" in e["modes"]:
                # A busy Mac can leave any extension stuck in its loading state, so each gets the same three chances.
                tries = 0
                while True:
                    tries += 1
                    load(out, site, e, "settle", "", port)
                    raw = os.path.join(out, "raw", "%s__%s__settle.json" % (site["id"], e["name"]))
                    page = (read(raw) or {}).get("page") or {}
                    if not e.get("path") or page.get("appliedNow") or tries == 3: break
                    os.remove(raw)
                if e.get("path"): print("[tries] %s %s %d %s load %.0f" % (site["id"], e["name"], tries, "applied" if page.get("appliedNow") else "not-applied", os.getloadavg()[0]), flush=True)
                if e["name"] == "none": load(out, site, e, "settle", "-again", port)
        print("[looks] %s %.0fs" % (site["id"], time.time() - t), flush=True)
    if looks:
        with ThreadPoolExecutor(2) as pool: list(pool.map(settle, sites))
    for i, site in enumerate(sites if timing else []):
        t = time.time()
        for e in exts:
            if "flash" in e["modes"]: load(out, site, e, "flash", "", port)
        cost = [e for e in exts if "cost" in e["modes"]]
        for rep in range(reps):
            k = (rep + i) % len(cost) if cost else 0
            for e in cost[k:] + cost[:k]: load(out, site, e, "cost", rep, port)
        print("[%d/%d] %s %.0fs" % (i + 1, len(sites), site["id"], time.time() - t), flush=True)
    report(out)
    print("done", flush=True)

main()
