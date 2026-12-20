#!/usr/bin/env python3
import re

with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

loader = """
<script>
(function(){
  fetch("hours.json?cb=" + Date.now()).then(function(r){ return r.ok ? r.json() : null; }).then(function(h){
    if (!h || !h.venues) return;
    function fmt(v){
      if (!v) return "";
      var days = v.days ? v.days + " \u00b7 " : "";
      var reg = v.regular || "";
      var hol = v.holiday ? " <span style=\"opacity:.8;font-size:12px\">(" + v.holiday + ")</span>" : "";
      return "<b>" + (v.name || "") + "</b> \u00b7 " + (v.location || "") + " \u00b7 " + days + reg + hol;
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

# Remove any previous hours loader
html = re.sub(r'<script>\s*\(function\(\)\{\s*fetch\("hours\.json.*?</script>', '', html, flags=re.DOTALL)

if '</body>' in html:
    html = html.replace('</body>', loader + '\n</body>', 1)
else:
    html += loader

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)

print("Banner loader updated for days + holiday hours")
