const SOURCE = "https://raw.githubusercontent.com/valentenick-bit/fl-board/main/index.html";

const BW = "605b2c9a38c8aaf67ecdb6dff209d34fa7ba97debfc814d7999323b41b640947@group.calendar.google.com";
const ENG = "a4e440841faec3345147ad56ddeb185206306d8bb01d0262c2e1d7dfa3f6d3c6@group.calendar.google.com";
const DELIV_ID = "1fdtZGOyKVZvxi480Ypp3XlEsyENSx4cA";
const KEY_ID = "1JhkFQtAHTEQCrzq-_JowhwZT3h48nK-p";
const FLIGHT_ID = "1sExkZ82XjLbegVoXeYP7iXUHmwa7DF2i";
const COMM_ID = "1NnpKNIiPTQch7s02z_PQ3u_MxwxRrq16";
const EVENTS_ID = "1Z-f0UAh1z2_JHAWy77Zx88oIu8x2HELI";
const MAPS_ID = "1SbVS5vyn_3BlauYniVZCnOERlBeWSIhq";

function asRaw(src) {
  src = String(src || "").trim();
  const blob = src.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i);
  if (blob) return "https://raw.githubusercontent.com/" + blob[1] + "/" + blob[2] + "/" + blob[3] + "/" + blob[4];
  return src;
}

function driveUrls(id) {
  return [
    "https://drive.usercontent.google.com/download?id=" + id + "&export=download&confirm=t",
    "https://drive.google.com/uc?export=download&id=" + id + "&confirm=t",
    "https://drive.google.com/uc?id=" + id + "&export=download"
  ];
}

function jsonOk(text) {
  if (!text || /^\s*</.test(text) || /accounts\.google\.com|Sign in/.test(text)) return null;
  try {
    JSON.parse(text);
    return text;
  } catch (e) {
    return null;
  }
}

function githubSibling(name) {
  const raw = asRaw(SOURCE);
  if (raw.indexOf("http") !== 0) return "";
  return raw.replace(/\/[^/?#]+(\?.*)?$/, "/" + name);
}

async function driveJson(id, name, fallback) {
  const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
  const urls = (id ? driveUrls(id) : []).concat([
    githubSibling(name),
    "https://cdn.jsdelivr.net/gh/valentenick-bit/fl-board@main/" + name,
    "https://raw.githubusercontent.com/valentenick-bit/fl-board/main/" + name
  ]).filter(Boolean);
  for (const src of urls) {
    try {
      const r = await fetch(src + (src.indexOf("?") >= 0 ? "&" : "?") + "cb=" + Date.now(), {
        headers: { "User-Agent": "Commons/1.0", Accept: "application/json" },
        cf: { cacheTtl: 0 }
      });
      const text = jsonOk(await r.text());
      if (text) return new Response(text, { status: 200, headers: hdr });
    } catch (e) {}
  }
  return new Response(JSON.stringify(fallback), { status: 200, headers: hdr });
}

async function grokBrief(env, payload) {
  const key = env && (env.XAI_API_KEY || env.GROK_API_KEY);
  const hdr = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*"
  };
  if (!key) return new Response(JSON.stringify({ ok: false, local: true }), { status: 200, headers: hdr });
  const sys = "You write Commons wall copy for a Florida Gulf home. Short, spoken, no lists of the same hour repeated. Never invent alerts, tides, or addresses. Return JSON {brief, ticker, answer} only.";
  const r = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({
      model: "grok-4-fast-non-reasoning",
      temperature: 0.4,
      messages: [
        { role: "system", content: sys },
        { role: "user", content: JSON.stringify(payload || {}) }
      ]
    })
  });
  const raw = await r.text();
  let brief = "", answer = "";
  try {
    const d = JSON.parse(raw);
    const txt = (((d.choices || [])[0] || {}).message || {}).content || "";
    try {
      const j = JSON.parse(txt);
      brief = j.brief || j.ticker || "";
      answer = j.answer || brief;
    } catch (e2) {
      brief = txt;
      answer = txt;
    }
  } catch (e) {}
  return new Response(JSON.stringify({ ok: true, brief: brief, ticker: brief, answer: answer }), { status: 200, headers: hdr });
}


const PIN_SEED = {
  updated: "",
  source: "Commons device pins",
  pins: [
    { zip: "06074", lat: 41.849, lon: -72.5215, place: "South Windsor CT", state: "CT", miles: 25 },
    { zip: "34223", lat: 27.001, lon: -82.368, place: "Englewood FL", state: "FL", miles: 25 }
  ]
};
let PIN_MEM = null;

function pinKey(p) {
  const z = String((p && p.zip) || "").replace(/\D/g, "").slice(0, 5);
  if (z.length === 5) return z;
  const lat = Number(p && p.lat), lon = Number(p && p.lon);
  if (isFinite(lat) && isFinite(lon)) return lat.toFixed(3) + "," + lon.toFixed(3);
  return "";
}

function mergePin(list, incoming) {
  const row = {
    zip: String(incoming.zip || "").replace(/\D/g, "").slice(0, 5),
    lat: incoming.lat == null ? null : Number(incoming.lat),
    lon: incoming.lon == null ? null : Number(incoming.lon),
    place: String(incoming.place || incoming.address || "").trim(),
    state: String(incoming.state || "").trim().toUpperCase().slice(0, 2),
    community: String(incoming.community || "").trim(),
    miles: Number(incoming.miles || incoming.eventMiles || 25) || 25,
    lastSeen: incoming.updated || incoming.lastSeen || new Date().toISOString()
  };
  const k = pinKey(row);
  if (!k) return list;
  const out = Array.isArray(list) ? list.slice() : [];
  const i = out.findIndex((p) => pinKey(p) === k);
  if (i >= 0) out[i] = Object.assign({}, out[i], row);
  else out.push(row);
  return out;
}

async function readPinRoster(env) {
  if (env && env.PINS) {
    try {
      const raw = await env.PINS.get("roster");
      if (raw) {
        const j = JSON.parse(raw);
        if (j && Array.isArray(j.pins)) {
          PIN_MEM = j;
          return j;
        }
      }
    } catch (e) {}
  }
  if (PIN_MEM && Array.isArray(PIN_MEM.pins) && PIN_MEM.pins.length) return PIN_MEM;
  try {
    const r = await fetch("https://cdn.jsdelivr.net/gh/valentenick-bit/fl-board@main/pins.json?cb=" + Date.now(), {
      headers: { "User-Agent": "Commons/1.0" },
      cf: { cacheTtl: 0, cacheEverything: false }
    });
    if (r.ok) {
      const j = await r.json();
      if (j && Array.isArray(j.pins)) {
        PIN_MEM = j;
        return j;
      }
    }
  } catch (e2) {}
  PIN_MEM = JSON.parse(JSON.stringify(PIN_SEED));
  PIN_MEM.updated = new Date().toISOString();
  return PIN_MEM;
}

async function writePinRoster(env, data) {
  PIN_MEM = data;
  if (env && env.PINS) {
    try { await env.PINS.put("roster", JSON.stringify(data)); } catch (e) {}
  }
}

function pinHeaders() {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type"
  };
}

async function handlePins(request, env) {
  const hdr = pinHeaders();
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: hdr });
  if (request.method === "GET") {
    const roster = await readPinRoster(env);
    return new Response(JSON.stringify(roster), { status: 200, headers: hdr });
  }
  if (request.method === "POST" || request.method === "PUT") {
    let incoming = {};
    try { incoming = await request.json(); } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: "bad json" }), { status: 400, headers: hdr });
    }
    const roster = await readPinRoster(env);
    roster.pins = mergePin(roster.pins, incoming);
    roster.updated = new Date().toISOString();
    roster.source = "Commons device pins";
    await writePinRoster(env, roster);
    return new Response(JSON.stringify({ ok: true, zip: String(incoming.zip || "").replace(/\D/g, "").slice(0, 5), count: roster.pins.length, pins: roster.pins }), { status: 200, headers: hdr });
  }
  return new Response(JSON.stringify({ ok: false, error: "use GET or POST" }), { status: 405, headers: hdr });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/pin" || url.pathname === "/pins") {
      return handlePins(request, env);
    }
    if (url.pathname === "/atcf") {
      const hdr = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: hdr });
      const file = String(url.searchParams.get("file") || "").replace(/[^a-z0-9.]/gi, "");
      if (!/^b[a-z]{2}\d{6}\.dat$/i.test(file)) {
        return new Response("bad file", { status: 400, headers: hdr });
      }
      const srcs = [
        "https://ftp.nhc.noaa.gov/atcf/btk/" + file,
        "http://ftp.nhc.noaa.gov/atcf/btk/" + file
      ];
      for (const src of srcs) {
        try {
          const r = await fetch(src, { headers: { "User-Agent": "CommonsBoard/1.0 (atcf)" }, cf: { cacheTtl: 120 } });
          if (!r.ok) continue;
          const txt = await r.text();
          if (txt && txt.length > 40 && !/<html/i.test(txt)) return new Response(txt, { status: 200, headers: hdr });
        } catch (e) {}
      }
      return new Response("", { status: 502, headers: hdr });
    }
    if (url.pathname === "/brief") {
      const hdr = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (request.method === "OPTIONS") return new Response(null, { headers: hdr });
      let payload = {};
      try { payload = await request.json(); } catch (e) {}
      return grokBrief(env, payload);
    }

    if (url.pathname === "/nws-alerts") {
      const hdr = { "content-type": "application/geo+json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const point = String(url.searchParams.get("point") || "").replace("%2C", ",").trim();
      const area = String(url.searchParams.get("area") || "FL").trim();
      const srcs = [];
      if (/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(point)) srcs.push("https://api.weather.gov/alerts/active?point=" + point);
      srcs.push("https://api.weather.gov/alerts/active?area=" + encodeURIComponent(area || "FL"));
      srcs.push("https://api.weather.gov/alerts/active?zone=FLC015");
      srcs.push("https://api.weather.gov/alerts/active?zone=FLC087");
      const ua = { "User-Agent": "CommonsBoard/1.0 (valente.nick@gmail.com)", Accept: "application/geo+json, application/json" };
      for (const src of srcs) {
        try {
          const r = await fetch(src, { headers: ua, cf: { cacheTtl: 45 } });
          if (!r.ok) continue;
          const text = await r.text();
          if (text && text.indexOf('"features"') >= 0) return new Response(text, { status: 200, headers: hdr });
        } catch (e) {}
      }
      return new Response(JSON.stringify({ type: "FeatureCollection", features: [], via: "empty" }), { status: 200, headers: hdr });
    }

    if (url.pathname === "/nws-proxy") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      let target = String(url.searchParams.get("u") || "").trim();
      if (target.indexOf("https://api.weather.gov/") !== 0) {
        return new Response(JSON.stringify({ error: "nws only" }), { status: 400, headers: hdr });
      }
      try {
        const r = await fetch(target, {
          headers: { "User-Agent": "CommonsBoard/1.0 (valente.nick@gmail.com)", Accept: "application/geo+json, application/json" },
          cf: { cacheTtl: 120 }
        });
        return new Response(await r.text(), { status: r.ok ? 200 : r.status, headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e && e.message || e) }), { status: 502, headers: hdr });
      }
    }

    if (url.pathname === "/quake") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      try {
        const r = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson", {
          headers: { "User-Agent": "CommonsBoard/1.0", Accept: "application/geo+json" },
          cf: { cacheTtl: 60 }
        });
        return new Response(await r.text(), { status: r.ok ? 200 : r.status, headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e && e.message || e) }), { status: 502, headers: hdr });
      }
    }


    if (url.pathname === "/osm-eats") {
      const lat = url.searchParams.get("lat");
      const lon = url.searchParams.get("lon");
      const miles = Math.min(50, Math.max(5, Number(url.searchParams.get("miles") || 25)));
      const rad = Math.round(miles * 1609.34);
      const q = `[out:json][timeout:30];(node["amenity"~"restaurant|fast_food|cafe|bar|pub|ice_cream|food_court|biergarten"](around:${rad},${lat},${lon}););out body 200;`;
      const overpass = "https://overpass.kumi.systems/api/interpreter?data=" + encodeURIComponent(q);
      return fetch(overpass, { headers: { "User-Agent": "CommonsBoard/1.0" } })
        .then(r => r.json())
        .then(d => {
          const places = (d.elements || []).filter(el => el.tags && el.tags.name).map(el => ({
            name: el.tags.name,
            lat: el.lat,
            lon: el.lon,
            addr: [el.tags["addr:street"], el.tags["addr:city"]].filter(Boolean).join(", "),
            types: [el.tags.amenity || "restaurant"],
            kind: el.tags.amenity || "restaurant",
            cuisine: el.tags.cuisine || ""
          }));
          return new Response(JSON.stringify({ places }), {
            headers: { "content-type": "application/json", "access-control-allow-origin": "*" }
          });
        })
        .catch(() => new Response(JSON.stringify({ places: [] }), {
          headers: { "content-type": "application/json", "access-control-allow-origin": "*" }
        }));
    }

    if (url.pathname === "/ics") {
      const id = url.searchParams.get("c") === "eng" ? ENG : BW;
      const src = "https://calendar.google.com/calendar/ical/" + encodeURIComponent(id) + "/public/basic.ics";
      const r = await fetch(src, { headers: { "User-Agent": "Commons/1.0" }, cf: { cacheTtl: 0 } });
      return new Response(await r.text(), {
        status: r.ok ? 200 : r.status,
        headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" }
      });
    }

    if (url.pathname === "/maps.json") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const urls = driveUrls(MAPS_ID);
      for (const src of urls) {
        try {
          const r = await fetch(src + (src.indexOf("?") >= 0 ? "&" : "?") + "cb=" + Date.now(), {
            headers: { "User-Agent": "Commons/1.0", Accept: "application/json" },
            cf: { cacheTtl: 0 }
          });
          const text = jsonOk(await r.text());
          if (text) return new Response(text, { status: 200, headers: hdr });
        } catch (e) {}
      }
      return new Response(JSON.stringify({ updated: "", gmapsKey: "", error: "maps.json is Drive-only" }), { status: 200, headers: hdr });
    }
    if (url.pathname === "/deliveries.json") {
      return driveJson(DELIV_ID, "deliveries.json", {
        updated: "",
        source: "Drive deliveries.json not readable",
        incoming: [],
        delivered: []
      });
    }
    if (url.pathname === "/key.json") {
      return driveJson(null, "key.json", { updated: "", error: "key.json is served from GitHub" });
    }
    if (url.pathname === "/flights.json") {
      return driveJson(FLIGHT_ID, "flights.json", {
        updated: "2026-09-06 10:00 ET",
        source: "fallback until Drive is Anyone with the link",
        flights: [{ who: "Dayna", flight: "Breeze MX537", from: "RSW", to: "BDL", when: "Sun Sep 6 10:00a", status: "Confirmed" }]
      });
    }
    if (url.pathname === "/community.json") {
      return driveJson(COMM_ID, "community.json", {
        updated: "",
        source: "Drive community.json not readable",
        need: [],
        announce: [],
        newsletters: [],
        surveys: [],
        archive: []
      });
    }
    if (url.pathname === "/events.json") {
      return driveJson("", "events.json", {
        updated: "",
        source: "GitHub events.json not readable — keep events.json on the fl-board repo, not Drive",
        events: []
      });
    }
    if (url.pathname === "/house.json" || url.pathname === "/house") {
      if (request.method === "POST") {
        return new Response(JSON.stringify({
          ok: false,
          error: "House list is stored as house.json on GitHub. Upload that file to the repo to share it."
        }), { status: 405, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" } });
      }
      return driveJson("", "house.json", {
        updated: "",
        source: "GitHub house.json not readable — keep house.json on the fl-board repo, not Drive"
      });
    }

    if (url.pathname === "/town-events") {
      const hdr = {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*"
      };
      if (request.method === "OPTIONS") return new Response(null, { headers: hdr });
      const key = url.searchParams.get("key") || "pLOeuGq2JL05uEGrZG7DuGWu6sh2OnMz";
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const miles = Math.min(100, Number(url.searchParams.get("r") || url.searchParams.get("miles") || 40));
      if (!isFinite(lat) || !isFinite(lon)) {
        return new Response(JSON.stringify({ error: "lat lon required" }), { status: 400, headers: hdr });
      }
      try {
        const start = new Date().toISOString().replace(/\.\d+Z$/, "Z");
        const tm = "https://app.ticketmaster.com/discovery/v2/events.json?apikey=" + encodeURIComponent(key) +
          "&latlong=" + lat + "," + lon + "&radius=" + miles + "&unit=miles&size=80&sort=date,asc&startDateTime=" + encodeURIComponent(start);
        const r = await fetch(tm, { cf: { cacheTtl: 180 } });
        const text = await r.text();
        return new Response(text, { status: r.ok ? 200 : r.status, headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e && e.message || e), _embedded: { events: [] } }), { status: 200, headers: hdr });
      }
    }

    if (url.pathname === "/places") {
      const hdr = {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*"
      };
      if (request.method === "OPTIONS") return new Response(null, { headers: hdr });
      const key = url.searchParams.get("key") || request.headers.get("x-goog-api-key") || "";
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const miles = Number(url.searchParams.get("miles") || 15);
      if (!key || !isFinite(lat) || !isFinite(lon)) {
        return new Response(JSON.stringify({ error: { message: "key, lat, lon required" } }), { status: 400, headers: hdr });
      }
      try {
        const mode = (url.searchParams.get("mode") || "").toLowerCase();
        const q = (url.searchParams.get("q") || "").trim();
        if (mode === "text" || q) {
          let body = {};
          try { if (request.method === "POST") body = await request.json(); } catch (e) { body = {}; }
          const textQuery = String(body.textQuery || q || "restaurants near me").slice(0, 200);
          const radius = Math.min(50000, Number(body.radius || miles * 1609.34));
          let r = await fetch("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": key,
              "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.rating,places.userRatingCount,places.currentOpeningHours,places.priceLevel,places.location,places.types"
            },
            body: JSON.stringify({
              textQuery: textQuery,
              pageSize: Math.min(20, Number(body.pageSize || 20)),
              locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius: radius } }
            })
          });
          const text = await r.text();
          return new Response(text, { status: r.ok ? 200 : r.status, headers: hdr });
        }
        let r = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": key,
            "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.rating,places.userRatingCount,places.currentOpeningHours,places.location,places.types"
          },
          body: JSON.stringify({
            includedTypes: ["restaurant"],
            maxResultCount: 20,
            rankPreference: "DISTANCE",
            locationRestriction: {
              circle: { center: { latitude: lat, longitude: lon }, radius: Math.min(50000, miles * 1609.34) }
            }
          })
        });
        let text = await r.text();
        if (r.ok && text.indexOf('"places"') >= 0) return new Response(text, { status: 200, headers: hdr });
        const legacy = "https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=" + lat + "," + lon + "&radius=" + Math.round(Math.min(50000, miles * 1609.34)) + "&type=restaurant&key=" + encodeURIComponent(key);
        r = await fetch(legacy, { cf: { cacheTtl: 120 } });
        const old = await r.json();
        const rows = (old.results || []).map(function (pl) {
          return {
            id: pl.place_id,
            displayName: { text: pl.name },
            formattedAddress: pl.vicinity || "",
            shortFormattedAddress: pl.vicinity || "",
            rating: pl.rating,
            userRatingCount: pl.user_ratings_total || 0,
            location: pl.geometry && pl.geometry.location ? { latitude: pl.geometry.location.lat, longitude: pl.geometry.location.lng } : {},
            types: pl.types || []
          };
        });
        return new Response(JSON.stringify({ places: rows, via: "legacy-nearby", status: old.status }), { status: 200, headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ error: { message: String(e && e.message || e) } }), { status: 502, headers: hdr });
      }
    }

    if (url.pathname === "/osm-eats") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const miles = Math.min(50, Math.max(5, Number(url.searchParams.get("miles") || 25)));
      if (!isFinite(lat) || !isFinite(lon)) return new Response(JSON.stringify({ places: [] }), { headers: hdr });
      const rad = Math.round(miles * 1609.34);
      const q = `[out:json][timeout:40];(node["amenity"~"restaurant|fast_food|cafe|bar|pub|ice_cream|food_court|biergarten"](around:${rad},${lat},${lon});way["amenity"~"restaurant|fast_food|cafe|bar|pub"](around:${rad},${lat},${lon}););out center body 400;`;
      const srcs = [
        "https://overpass.kumi.systems/api/interpreter?data=" + encodeURIComponent(q),
        "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(q)
      ];
      for (const src of srcs) {
        try {
          const r = await fetch(src, { headers: { "User-Agent": "Commons/1.0" }, cf: { cacheTtl: 180 } });
          if (!r.ok) continue;
          const d = await r.json();
          const els = d.elements || [];
          const places = els.filter(function (el) { return el.tags && el.tags.name; }).map(function (el) {
            const la = el.lat || (el.center && el.center.lat);
            const lo = el.lon || (el.center && el.center.lon);
            const tags = el.tags || {};
            const addr = [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"], tags["addr:state"]].filter(Boolean).join(" ");
            return {
              name: tags.name,
              lat: la,
              lon: lo,
              addr: addr || tags["addr:city"] || "",
              phone: tags.phone || tags["contact:phone"] || "",
              website: tags.website || tags["contact:website"] || "",
              types: [tags.amenity || "restaurant"],
              kind: tags.amenity || "restaurant",
              cuisine: tags.cuisine || "",
              displayName: { text: tags.name },
              formattedAddress: addr,
              location: { latitude: la, longitude: lo }
            };
          }).filter(function (p) { return p.lat && p.lon; });
          if (places.length) return new Response(JSON.stringify({ places: places, via: "osm", count: places.length }), { headers: hdr });
        } catch (e) {}
      }
      return new Response(JSON.stringify({ places: [], via: "osm-empty" }), { headers: hdr });
    }

    if (url.pathname === "/onebite") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const lat = url.searchParams.get("lat");
      const lon = url.searchParams.get("lon");
      const limit = Math.min(200, Math.max(10, Number(url.searchParams.get("limit") || 100)));
      if (!lat || !lon) return new Response(JSON.stringify([]), { headers: hdr });
      try {
        const src = "https://api.onebite.app/venue?lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lon) + "&limit=" + limit;
        const r = await fetch(src, { headers: { "User-Agent": "Commons/1.0", Accept: "application/json" }, cf: { cacheTtl: 3600 } });
        if (!r.ok) return new Response(JSON.stringify([]), { headers: hdr });
        const data = await r.json();
        return new Response(JSON.stringify(Array.isArray(data) ? data : []), { headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify([]), { headers: hdr });
      }
    }

    if (url.pathname === "/busy") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const q = String(url.searchParams.get("q") || "").trim().slice(0, 120);
      if (q.length < 4) return new Response(JSON.stringify({ q: q, label: "" }), { headers: hdr });
      const src = "https://r.jina.ai/https://www.google.com/maps/search/" + encodeURIComponent(q);
      try {
        const r = await fetch(src, { headers: { "User-Agent": "Commons/1.0", Accept: "text/plain" }, cf: { cacheTtl: 600 } });
        const text = (await r.text()).slice(0, 20000);
        const low = text.toLowerCase();
        let label = "";
        let level = "";
        if (/wait time[^.]{0,40}(\d+)\s*min/.test(low) || /(\d+)\s*(?:min|minute) wait/.test(low)) {
          const m = low.match(/(\d+)\s*(?:min|minute)/);
          const n = m ? parseInt(m[1], 10) : 0;
          if (n >= 20) { label = n + " min wait"; level = "long"; }
          else if (n >= 10) { label = n + " min wait"; level = "busy"; }
        } else if (/as busy as it gets|packed|crowded/.test(low)) { label = "Packed"; level = "long"; }
        else if (/a little busy|busier than usual|usually busy/.test(low)) { label = "Busy"; level = "busy"; }
        else if (/not too busy|not busy|usually not busy|quiet/.test(low)) { label = "Quiet"; level = "quiet"; }
        return new Response(JSON.stringify({ q: q, label: label, level: level }), { headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ q: q, label: "" }), { headers: hdr });
      }
    }

    if (url.pathname === "/adsb") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const lat = url.searchParams.get("lat");
      const lon = url.searchParams.get("lon");
      const dist = url.searchParams.get("dist") || "100";
      if (lat && lon) {
        const srcs = [
          "https://opendata.adsb.fi/api/v2/lat/" + Number(lat).toFixed(2) + "/lon/" + Number(lon).toFixed(2) + "/dist/" + dist,
          "https://api.adsb.lol/v2/lat/" + Number(lat).toFixed(2) + "/lon/" + Number(lon).toFixed(2) + "/dist/" + dist
        ];
        for (const src of srcs) {
          try {
            const r = await fetch(src, {
              headers: { "User-Agent": "Mozilla/5.0 Commons/1.0", Accept: "application/json" },
              cf: { cacheTtl: 15, cacheEverything: false }
            });
            if (!r.ok) continue;
            const d = await r.json();
            const ac = (d && (d.ac || d.aircraft)) || [];
            if (ac.length) return new Response(JSON.stringify({ ac: ac }), { status: 200, headers: hdr });
          } catch (e) {}
        }
        return new Response(JSON.stringify({ ac: [] }), { status: 200, headers: hdr });
      }
      const call = String(url.searchParams.get("c") || "").replace(/\s+/g, "").toUpperCase();
      const hexQ = String(url.searchParams.get("hex") || "").replace(/\s+/g, "").toLowerCase();
      const known = { MXY537: "a25b66", MX537: "a25b66" };
      const hex = hexQ || known[call] || "";
      const srcs = [];
      if (hex) srcs.push("https://api.adsb.lol/v2/hex/" + hex);
      if (call) srcs.push("https://api.adsb.lol/v2/callsign/" + call);
      srcs.forEach(function (s) {
        srcs.push("https://api.allorigins.win/raw?url=" + encodeURIComponent(s));
      });
      const tried = [];
      for (const src of srcs) {
        try {
          const r = await fetch(src, {
            headers: { "User-Agent": "Mozilla/5.0 Commons/1.0", Accept: "application/json" },
            cf: { cacheTtl: 0, cacheEverything: false }
          });
          tried.push((r.ok ? "ok " : "bad ") + src.replace("https://", "").slice(0, 48));
          if (!r.ok) continue;
          let text = await r.text();
          if (!text || text.charAt(0) !== "{") continue;
          const d = JSON.parse(text);
          const ac = (d && d.ac && d.ac[0]) || null;
          if (ac && (ac.lat || ac.hex || ac.flight)) {
            d.via = src.slice(0, 80);
            return new Response(JSON.stringify(d), { status: 200, headers: hdr });
          }
        } catch (e) {
          tried.push("err " + src.replace("https://", "").slice(0, 40));
        }
      }
      return new Response(JSON.stringify({ ac: [], tried: tried }), { status: 200, headers: hdr });
    }

    if (url.pathname === "/fa-times") {
      const hdr = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" };
      const call = String(url.searchParams.get("call") || "").replace(/\s+/g, "").toUpperCase();
      if (!call) return new Response(JSON.stringify({ found: false }), { status: 200, headers: hdr });
      try {
        const faUrl = "https://www.flightaware.com/live/flight/" + encodeURIComponent(call);
        const r = await fetch(faUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36", Accept: "text/html" },
          cf: { cacheTtl: 60, cacheEverything: false }
        });
        if (!r.ok) return new Response(JSON.stringify({ found: false }), { status: 200, headers: hdr });
        const html = await r.text();
        const originIata = (html.match(/"origin":\{[^}]*"iata":"([A-Z]{3})"/) || [])[1] || "";
        const destIata = (html.match(/"destination":\{[^}]*"iata":"([A-Z]{3})"/) || [])[1] || "";
        const originCity = (html.match(/"origin":\{[^}]*"friendlyLocation":"([^"]+)"/) || [])[1] || originIata;
        const destCity = (html.match(/"destination":\{[^}]*"friendlyLocation":"([^"]+)"/) || [])[1] || destIata;
        const origin = originIata;
        const dest = destIata;
        const phaseMatch = html.match(/FP_Enroute_And_On_Time|FP_Departing_Soon|FP_Landed_Ago|FP_Arrived_At|FP_Taxiing/);
        const phase = phaseMatch ? phaseMatch[0].replace("FP_", "").replace(/_/g, " ") : "";
        const found = !!(origin && dest && origin !== dest);
        return new Response(JSON.stringify({ found: found, origin: origin, dest: dest, originCity: originCity, destCity: destCity, phase: phase, dep: null, arr: null, depDelay: null, arrDelay: null }), { status: 200, headers: hdr });
      } catch (e) {
        return new Response(JSON.stringify({ found: false }), { status: 200, headers: hdr });
      }
    }

    const raw = asRaw(SOURCE);
    if (raw.indexOf("http") !== 0) {
      return new Response("Set SOURCE to the GitHub Raw URL of index.html.", { status: 500 });
    }

    const git = raw + (raw.indexOf("?") >= 0 ? "&" : "?") + "cb=" + Date.now();

    const r = await fetch(git, {
      headers: { "User-Agent": "Commons/1.0", "Accept": "text/html", "Cache-Control": "no-cache" },
      cf: { cacheTtl: 0, cacheEverything: false }
    });
    if (!r.ok) {
      return new Response("GitHub " + r.status + " for " + git, { status: 502, headers: { "content-type": "text/plain" } });
    }
    const text = await r.text();
    return new Response(text, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate, max-age=0",
        "pragma": "no-cache",
        "cdn-cache-control": "no-store",
        "cloudflare-cdn-cache-control": "no-store"
      }
    });
  }
};
