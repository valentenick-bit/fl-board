#!/usr/bin/env python3
import re

with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

# --- Version bump ---
# Find current BOARD_VER (default 1995 if missing)
m = re.search(r'window\.BOARD_VER\s*=\s*(\d+)', html)
current = int(m.group(1)) if m else 1995
new_ver = current + 1

# Update or insert BOARD_VER
if m:
    html = re.sub(r'window\.BOARD_VER\s*=\s*\d+', f'window.BOARD_VER = {new_ver}', html, count=1)
else:
    # Insert near top of script or after <body>
    if '<script>' in html:
        html = html.replace('<script>', f'<script>\nwindow.BOARD_VER = {new_ver};\n', 1)
    else:
        html = f'<script>window.BOARD_VER = {new_ver};</script>\n' + html

# Update hardcoded header stamp
html = re.sub(r'(<span[^>]*id="hdr-ver"[^>]*>)v?\d+(</span>)', rf'\1v{new_ver}\2', html, count=1)
# Fallback: any leftover v#### in the header area
html = re.sub(r'(>v)\d{3,5}(<)', rf'\1{new_ver}\2', html, count=1)

print(f"Version bumped: {current} -> {new_ver}")

# --- Banner structure ---
banner = '''<div id="comm-hours-banner" style="background:#1b2a4a;color:#f7f1e6;border-radius:12px;padding:10px 14px;margin:0 0 12px;font-size:14px;line-height:1.45;display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center">
  <span id="ht-hours"><b>High Tide Bar & Grill</b> · Poolside · Wed–Sun · open 11am</span>
  <span id="cafe-hours"><b>Capri Club Cafe</b> · Coffee & light bites · Daily · 8am–2pm</span>
  <span id="wl-hours" style="opacity:.85"><b>Waterline</b> · check notices for status</span>
  <span style="opacity:.75;font-size:12px">Updated from TownSq / Beach Talk</span>
</div>'''

if 'id="comm-hours-banner"' in html:
    html = re.sub(r'<div id="comm-hours-banner".*?</div>', banner, html, count=1, flags=re.DOTALL)
else:
    if '<body' in html:
        html = re.sub(r'(<body[^>]*>)', r'\1\n' + banner, html, count=1)
    else:
        html = banner + html

loader = """
<script>
(function(){
  fetch("hours.json?cb=" + Date.now()).then(function(r){ return r.ok ? r.json() : null; }).then(function(h){
    if (!h || !h.venues) return;
    function fmt(v){
      if (!v) return "";
      var days = v.days ? v.days + " · " : "";
      var reg = v.regular || "";
      var hol = v.holiday ? " <span style=\"opacity:.8;font-size:12px\">(" + v.holiday + ")</span>" : "";
      return "<b>" + (v.name || "") + "</b> · " + (v.location || "") + " · " + days + reg + hol;
    }
    var ht = document.getElementById("ht-hours");
    var cafe = document.getElementById("cafe-hours");
    var wl = document.getElementById("wl-hours");
    if (ht && h.venues.highTide) ht.innerHTML = fmt(h.venues.highTide);
    if (cafe && h.venues.capriCafe) cafe.innerHTML = fmt(h.venues.capriCafe);
    if (wl && h.venues.waterline) wl.innerHTML = fmt(h.venues.waterline);
  }).catch(function(){});
})();
</script>
"""

html = re.sub(r'<script>\s*\(function\(\)\{\s*fetch\("hours\.json.*?</script>', '', html, flags=re.DOTALL)

if '</body>' in html:
    html = html.replace('</body>', loader + '\n</body>', 1)
else:
    html += loader

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)

print(f"Banner + version updated to v{new_ver}")
