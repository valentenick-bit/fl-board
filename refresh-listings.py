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
    urls = re.findall(r'(https://mlsgrid-ltrhomes\.b-cdn\.net/images/[^"\'\s]+\.(?:jpg|jpeg|webp|png))', html, re.I)
    urls += re.findall(r'(https://[^"\'\s]+\.(?:jpg|jpeg|webp|png))', html, re.I)
    seen, out = set(), []
    for u in urls:
      if u in seen: continue
      if any(x in u.lower() for x in ["logo", "icon", "pixel", "1x1", "spacer"]):
        continue
      seen.add(u)
      out.append(u)
    return out

html = fetch(LIST_URL)
if not html:
    print("list page failed; aborting")
    raise SystemExit(1)

addr_matches = re.findall(r'(\d{3,5}\s+[A-Za-z0-9\s]+(?:Dr|Ct|Ave|Rd|Way|St|Ln|Blvd|Pl),\s*Englewood,\s*FL\s*34223)', html)
alts = re.findall(r'alt="(\d{3,5}\s+[^"]{5,80})"', html)
addresses = list(dict.fromkeys(addr_matches + [a.strip() for a in alts if "Englewood" in a or True]))

try:
    with open("listings.json") as f:
      old = json.load(f)
    old_list = old.get("listings") or []
except Exception:
    old_list = []
prior = {key_of(x.get("addr")): x for x in old_list if key_of(x.get("addr"))}

listings, seen = [], set()

for addr in addresses:
    if not addr or "Englewood" not in addr:
      continue
    key = key_of(addr)
    if not key or key in seen:
      continue
    seen.add(key)

    pos = html.find(addr)
    window = html[max(0, pos-1200):pos+1200] if pos >= 0 else ""

    prev = prior.get(key) or {}

    price_m = re.search(r'\$([0-9,]{5,})', window)
    price = parse_number(price_m.group(1)) if price_m else (prev.get("price") or 0)

    bb_m = re.search(r'(\d+(?:\.\d+)?)\s*bd\s*·\s*(\d+(?:\.\d+)?)\s*ba\s*·\s*([0-9,]+)\s*sqft', window)
    beds = parse_float(bb_m.group(1)) if bb_m else (prev.get("beds") or 0)
    baths = parse_float(bb_m.group(2)) if bb_m else (prev.get("baths") or 0)
    sqft = parse_number(bb_m.group(3)) if bb_m else (prev.get("sqft") or 0)

    dom_m = re.search(r'(\d+)\s*days? on market|Listed today', window, re.I)
    if dom_m:
      dom = 0 if "today" in (dom_m.group(0) or "").lower() else int(dom_m.group(1) or 0)
    else:
      dom = prev.get("dom") or 0

    year_m = re.search(r'Built\s*(\d{4})', window)
    year = int(year_m.group(1)) if year_m else (prev.get("year") or 0)

    hoa_m = re.search(r'Fees\s*\$([0-9,]+)/mo', window)
    hoa = parse_number(hoa_m.group(1)) if hoa_m else (prev.get("hoa") or 0)

    mls_m = re.search(r'MLS#\s*([A-Z0-9]+)', window)
    mls = mls_m.group(1) if mls_m else (prev.get("mls") or "")

    prior_photos = list(prev.get("photos") or [])
    prior_img = prev.get("img") or ""
    if prior_img and prior_img not in prior_photos:
      prior_photos.insert(0, prior_img)

    list_photos = extract_photos(window)

    detail_photos = []
    detail_candidates = []
    nearby_hrefs = re.findall(r'href="([^"]+)"', window)
    for h in nearby_hrefs:
      if any(x in h.lower() for x in ["listing", "property", "mls", mls.lower() if mls else ""]):
        detail_candidates.append(h if h.startswith("http") else "https://www.ltrhomes.com" + h)
    if mls:
      detail_candidates += [
        f"https://www.ltrhomes.com/listing/{mls}",
        f"https://www.ltrhomes.com/property/{mls}",
        f"https://www.ltrhomes.com/englewood-fl/{mls}",
      ]
    for cand in detail_candidates[:4]:
      dhtml = fetch(cand)
      if dhtml and len(dhtml) > 500:
        detail_photos = extract_photos(dhtml)
        if detail_photos:
          print(f"detail photos for {addr}: {len(detail_photos)} from {cand}")
          break
      time.sleep(0.4)

    candidates = detail_photos or list_photos
    if len(candidates) > len(prior_photos):
      photos = candidates
    else:
      photos = prior_photos
    img = photos[0] if photos else prior_img

    if not beds and prev.get("beds"):
      beds = prev["beds"]
    if not baths and prev.get("baths"):
      baths = prev["baths"]
    if not sqft and prev.get("sqft"):
      sqft = prev["sqft"]
    if not year and prev.get("year"):
      year = prev["year"]
    if not mls and prev.get("mls"):
      mls = prev["mls"]
    if not hoa and prev.get("hoa"):
      hoa = prev["hoa"]
    if not dom and prev.get("dom"):
      dom = prev["dom"]

    listings.append({
      "addr": addr,
      "price": price or prev.get("price") or 0,
      "beds": beds,
      "baths": baths,
      "sqft": sqft,
      "year": year,
      "mls": mls,
      "hoa": hoa,
      "img": img,
      "photos": photos,
      "desc": prev.get("desc") or "Active BeachWalk listing.",
      "dom": dom,
      "history": prev.get("history") or []
    })

print(f"parsed {len(listings)} from LTR")

old_with_img = sum(1 for x in old_list if x.get("img"))
new_with_img = sum(1 for x in listings if x.get("img"))
if len(listings) < 8:
    print(f"parse thin ({len(listings)}); keeping prior {len(old_list)}")
    listings = old_list
elif new_with_img < old_with_img - 2 and old_with_img >= 8:
    print(f"images dropped significantly; keeping prior")
    listings = old_list

out = {
    "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "source": "LTR Homes active MLS (list + detail pages)",
    "listings": listings
}
with open("listings.json", "w") as f:
    json.dump(out, f, indent=2)
print(f"wrote {len(listings)} listings, {sum(1 for x in listings if x.get('img'))} with photos, {sum(len(x.get('photos') or []) for x in listings)} total photo URLs")
