#!/usr/bin/env python3
import json, re, urllib.request, time
from datetime import datetime, timezone

LIST_URL = "https://www.ltrhomes.com/englewood-fl/beachwalk-by-manasota-key/listings"

def fetch(u):
    try:
        req = urllib.request.Request(u, headers={
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        })
        with urllib.request.urlopen(req, timeout=25) as r:
          return r.read().decode("utf-8", errors="ignore")
    except Exception as e:
        print(f"fetch failed {u}: {e}")
        return ""

def key_of(addr):
    return re.sub(r"[^a-z0-9]", "", (addr or "").lower())[:28]

def parse_number(s):
    if not s: return 0
    return int(re.sub(r"[^0-9]", "", s) or 0)

def parse_float(s):
    if not s: return 0.0
    try:
      return float(re.sub(r"[^0-9.]", "", s) or 0)
    except:
      return 0.0

def extract_photos(html):
    if not html:
      return []
    urls = re.findall(r'(https://mlsgrid-ltrhomes\.b-cdn\.net/images/[^"\'\\s]+\.(?:jpg|jpeg|webp|png))', html, re.I)
    seen, out = set(), []
    for u in urls:
      u = u.rstrip('\\')
      if u in seen: continue
      if any(x in u.lower() for x in ["logo", "icon", "pixel", "1x1", "spacer"]):
        continue
      seen.add(u)
      out.append(u)
    return out

def extract_detail_links(html):
    links = re.findall(r'href="(/listing/[^"]+)"', html)
    full = []
    seen = set()
    for l in links:
      url = "https://www.ltrhomes.com" + l if l.startswith("/") else l
      if url not in seen:
        seen.add(url)
        full.append(url)
    return full

def addr_from_url(url):
    m = re.search(r'/listing/([a-z0-9-]+)-englewood', url, re.I)
    if m:
      slug = m.group(1).replace("-", " ").title()
      return slug + ", Englewood, FL 34223"
    return ""

html = fetch(LIST_URL)
if not html:
    print("list page failed; aborting")
    raise SystemExit(1)

detail_urls = extract_detail_links(html)
print(f"found {len(detail_urls)} detail page links")

try:
    with open("listings.json") as f:
      old = json.load(f)
    old_list = old.get("listings") or []
except Exception:
    old_list = []
prior = {key_of(x.get("addr")): x for x in old_list if key_of(x.get("addr"))}

listings, seen = [], set()

for durl in detail_urls:
    addr_guess = addr_from_url(durl)
    key = key_of(addr_guess)
    if not key or key in seen:
      continue
    seen.add(key)

    dhtml = fetch(durl)
    if not dhtml or len(dhtml) < 500:
      print(f"detail failed: {durl}")
      continue

    photos = extract_photos(dhtml)
    print(f"{addr_guess}: {len(photos)} photos from {durl}")

    prev = prior.get(key) or {}
    prior_photos = list(prev.get("photos") or [])
    prior_img = prev.get("img") or ""
    if prior_img and prior_img not in prior_photos:
      prior_photos.insert(0, prior_img)

    if len(photos) > len(prior_photos):
      final_photos = photos
    else:
      final_photos = prior_photos if prior_photos else photos
    img = final_photos[0] if final_photos else prior_img

    price_m = re.search(r'\$([0-9,]{5,})', dhtml)
    price = parse_number(price_m.group(1)) if price_m else (prev.get("price") or 0)

    bb_m = re.search(r'(\d+(?:\.\d+)?)\s*bd[s]?\s*[·\u00b7]\s*(\d+(?:\.\d+)?)\s*ba[s]?\s*[·\u00b7]\s*([0-9,]+)\s*sq', dhtml)
    beds = parse_float(bb_m.group(1)) if bb_m else (prev.get("beds") or 0)
    baths = parse_float(bb_m.group(2)) if bb_m else (prev.get("baths") or 0)
    sqft = parse_number(bb_m.group(3)) if bb_m else (prev.get("sqft") or 0)

    year_m = re.search(r'Built\s*(\d{4})|Year built[^0-9]*(\d{4})', dhtml)
    year = int(year_m.group(1) or year_m.group(2) or 0) if year_m else (prev.get("year") or 0)

    hoa_m = re.search(r'Fees\s*\$([0-9,]+)|HOA[^$]*\$([0-9,]+)', dhtml)
    hoa = parse_number(hoa_m.group(1) or hoa_m.group(2) or "0") if hoa_m else (prev.get("hoa") or 0)

    mls_m = re.search(r'MLS#?\s*([A-Z0-9]+)', dhtml)
    mls = mls_m.group(1) if mls_m else (prev.get("mls") or "")

    if not beds and prev.get("beds"): beds = prev["beds"]
    if not baths and prev.get("baths"): baths = prev["baths"]
    if not sqft and prev.get("sqft"): sqft = prev["sqft"]
    if not year and prev.get("year"): year = prev["year"]
    if not mls and prev.get("mls"): mls = prev["mls"]
    if not hoa and prev.get("hoa"): hoa = prev["hoa"]

    listings.append({
      "addr": addr_guess or prev.get("addr") or "",
      "price": price or prev.get("price") or 0,
      "beds": beds,
      "baths": baths,
      "sqft": sqft,
      "year": year,
      "mls": mls,
      "hoa": hoa,
      "img": img,
      "photos": final_photos,
      "desc": prev.get("desc") or "Active BeachWalk listing.",
      "dom": prev.get("dom") or 0,
      "history": prev.get("history") or []
    })
    time.sleep(0.5)

print(f"parsed {len(listings)} from detail pages")

old_with_photos = sum(1 for x in old_list if len(x.get("photos") or []) > 1)
new_with_photos = sum(1 for x in listings if len(x.get("photos") or []) > 1)
if len(listings) < 8:
    print(f"parse thin ({len(listings)}); keeping prior {len(old_list)}")
    listings = old_list
elif new_with_photos < old_with_photos and old_with_photos > 0:
    print(f"photo galleries dropped; merging prior photos")
    by_key = {key_of(x.get("addr")): x for x in listings}
    for oldx in old_list:
      k = key_of(oldx.get("addr"))
      if k in by_key:
        old_ph = oldx.get("photos") or []
        new_ph = by_key[k].get("photos") or []
        if len(old_ph) > len(new_ph):
          by_key[k]["photos"] = old_ph
          by_key[k]["img"] = old_ph[0] if old_ph else by_key[k].get("img")
    listings = list(by_key.values())

out = {
    "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "source": "LTR Homes active MLS (detail page galleries)",
    "listings": listings
}
with open("listings.json", "w") as f:
    json.dump(out, f, indent=2)
print(f"wrote {len(listings)} listings, {sum(len(x.get('photos') or []) for x in listings)} total photo URLs")
