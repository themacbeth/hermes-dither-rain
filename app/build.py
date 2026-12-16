"""Build maker.html from src/studio.template.html.   python build.py
The plugin ships the built file; this script is here so a reviewer can rebuild it and diff it. It only concatenates the files in this folder
(and switches the template's browser-only "public" and "simple" modes on). No network address survives into the result."""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
rd = lambda f: open(os.path.join(HERE, f), encoding="utf8").read()
t = rd("src/studio.template.html")
# engines.js (the Builder's piece-export engine variants) is not part of this plugin: the page only needs the engine itself
for tag, f in [("SOURCES", "sources.js"), ("LOOKS", "looks.js"), ("ENGINE", "src/engine.js"), ("PIECE", "src/piece.js"), ("RC", "src/rc.js")]:
    t = t.replace("/*__%s__*/" % tag, rd(f))
t = t.replace("/*__ENGINES__*/", "const AB_ENGINES = {};")
m = t.replace("/*__PUBLIC__*/false", "true").replace("/*__SIMPLE__*/false", "true").replace("<!--__BUILDER_TITLE__-->", "")
banned = ["mint", "gwei", "ethereum", "knight", "gargoyle", "medieval", "arweave", "manifold", "http://", "https://"]
low = m.lower()
hits = {w: low.count(w) for w in banned if w in low}
assert not hits, "words that must not be in the page: %s" % hits
open(os.path.join(HERE, "maker.html"), "w", encoding="utf8", newline="\n").write(m)
print("maker.html", len(m.encode("utf8")), "bytes")
