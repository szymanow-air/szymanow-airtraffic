
"use strict";

const $ = id => document.getElementById(id);

const DEFAULT_FEED =
  "https://szymanow-airtraffic-api.4ghj2wp82k.workers.dev/flights.json";

const REFRESH_MS = 10000;
const STALE_MS = 45000;

// Przybliżone centrum Szymanowa
const center = {lat: 51.19, lon: 17.02};

// Opcjonalny zapis archiwalny do testowania
const snapshot = {
  "4baa73":["4baa73",0,0,327.60016,36025,431,"0000",0,"","",1797779745,"","","",false,0,""],
  "4bc885":["4bc885",0,0,127.3574,33800,447,"7604",0,"","",1797779747,"","","",false,992,"PGT5GX"],
  "471dba":["471dba",51.42,17.96,318.85452,26100,400,"2010",0,"","",1797779747,"","","",false,768,"WZZ45MY"],
  "896478":["896478",0,0,144.0603,37025,480,"2754",0,"","",1797779740,"","","",false,-736,"UAE11W"],
  "48c233":["48c233",0,0,265.19843,5850,254,"4524",0,"","",1797779735,"","","",false,960,"RYR9775"],
  "010146":["010146",51.8,17.9,148.80907,35025,432,"6036",0,"","",1797779747,"","","",false,0,"MSR760"],
  "48e97a":["48e97a",52.14,18.37,277.04578,35275,360,"6157",0,"","",1797779747,"","","",false,1216,"LOT6NK"],
  "471f41":["471f41",51.68,17.95,256.76898,34000,345,"1000",0,"","",1797779747,"","","",false,-64,"WZZ4109"],
  "348342":["348342",51.31,17.57,139.08562,20950,418,"5412",0,"","",1797779747,"","","",false,768,"WFL7507"],
  "4bb84d":["4bb84d",51.33,16.84,150.13884,35050,427,"7633",0,"","",1797779747,"","","",false,64,"PGT36YP"],
  "4d242c":["4d242c",0,0,132.07114,35025,457,"1000",0,"","",1797779747,"","","",false,-192,"WMT974"]
};

// Formatowanie i walidacja

const num = n =>
  (n === null ||
   n === undefined ||
   n === "" ||
   typeof n === "boolean" ||
   !Number.isFinite(Number(n)))
    ? null
    : Number(n);

const str = n => typeof n === "string" ? n.trim() : "";

const fmt = (n, d = 0) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("pl-PL", {
        maximumFractionDigits: d,
        minimumFractionDigits: d
      }).format(n);

const dateformat = new Intl.DateTimeFormat("pl-PL", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Warsaw"
});

const timeformat = new Intl.DateTimeFormat("pl-PL", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Warsaw"
});

const esc = v => String(v ?? "—").replace(
  /[&<>"']/g,
  c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c])
);

const dist = (a, b) => {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * r) *
    Math.cos(b.lat * r) *
    Math.sin(dLon / 2) ** 2;

  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

function position(a) {
  return (
    a.lat !== null &&
    a.lon !== null &&
    (a.lat !== 0 || a.lon !== 0) &&
    Math.abs(a.lat) <= 85 &&
    Math.abs(a.lon) <= 180
  );
}

function dateValue(v) {
  if (v === null || v === undefined || v === "") {
    return null;
  }

  const t = typeof v === "number"
    ? (v < 1e12 ? v * 1000 : v)
    : Date.parse(v);

  return Number.isFinite(t) &&
    t > 0 &&
    t < 8640000000000000
      ? t
      : null;
}

// Odczyt danych radarowych

function parse(raw) {
  let source = raw.flights ?? raw.aircraft ?? raw;

  let list = Array.isArray(source)
    ? source.map((r, i) => [
        r.hex ?? r.icao ?? r[0] ?? String(i), r
      ])
    : Object.entries(source);

  return list
    .filter(([k, r]) =>
      Array.isArray(r) ||
      r && typeof r === "object" &&
      (r.hex || r.icao || /^[a-f0-9]{6}$/i.test(k))
    )
    .map(([k, r]) => {
      let a;

      if (Array.isArray(r)) {
        a = {
          hex: str(r[0] ?? k),
          lat: num(r[1]),
          lon: num(r[2]),
          heading: num(r[3]),
          altitude: num(r[4]),
          speed: num(r[5]),
          squawk: str(r[6]),
          type: str(r[8]),
          registration: str(r[9]),
          time: dateValue(r[10]),
          origin: str(r[11]),
          destination: str(r[12]),
          flight: str(r[13]),
          ground: typeof r[14] === "boolean" ? r[14] : null,
          vertical: num(r[15]),
          callsign: str(r[16]),
          source: r[7],
          extra: r.slice(17)
        };
      } else {
        a = {
          hex: str(r.hex ?? r.icao ?? k),
          lat: num(r.lat ?? r.latitude),
          lon: num(r.lon ?? r.longitude),
          heading: num(r.track ?? r.heading),
          altitude: num(r.alt_baro ?? r.altitude ?? r.alt),
          speed: num(r.gs ?? r.speed),
          squawk: str(r.squawk),
          type: str(r.t ?? r.type),
          registration: str(r.r ?? r.registration),
          time: dateValue(r.time ?? r.timestamp ?? raw.updated),
          origin: str(r.origin),
          destination: str(r.destination),
          flight: str(r.flight_number),
          ground: r.alt_baro === "ground"
            ? true
            : typeof r.on_ground === "boolean"
              ? r.on_ground
              : null,
          vertical: num(r.baro_rate ?? r.vert_rate ?? r.vertical),
          callsign: str(r.callsign ?? r.flight),
          source: str(r.source),
          extra: [],
          messages: num(r.messages),
          rssi: num(r.rssi),
          seen: num(r.seen)
        };
      }

      a.hex = a.hex.toUpperCase();
      a.pos = position(a);
      a.distance = a.pos ? dist(center, a) : null;

      return a;
    });
}

const band = a =>
  a.altitude == null
    ? "#9daabf"
    : a.altitude <= 10000
      ? "#46d4a0"
      : a.altitude <= 25000
        ? "#69b5ff"
        : "#d6b3ff";

let planes = [];
let selected = null;
let mode = "feed";
let lastUpdated = null;
let feedUrl = "";
let interval = null;
let pending = false;
let feedGeneration = 0;
let feedState = "loading";

function readSource(raw, kind) {
  if (!raw || typeof raw !== "object") {
    throw Error("Nieprawidłowy format JSON.");
  }

  if (
    !Array.isArray(raw) &&
    raw.flights === undefined &&
    raw.aircraft === undefined &&
    Object.keys(raw).some(k => !/^[a-f0-9]{6}$/i.test(k))
  ) {
    throw Error("To nie jest plik samolotów. Użyj flights.json, a nie monitor.json.");
  }

  if (
    Array.isArray(raw) &&
    raw.some(r => !r || typeof r !== "object")
  ) {
    throw Error("Nieprawidłowa lista samolotów.");
  }

  const next = parse(raw);

  if (
    next.length === 0 &&
    Object.keys(raw.flights ?? raw.aircraft ?? raw).length > 0
  ) {
    throw Error("Nie odnaleziono rekordów samolotów.");
  }

  planes = next;
  mode = kind;

  lastUpdated =
    dateValue(raw.updated ?? raw.now) ??
    (Math.max(0, ...planes.map(a => a.time ?? 0)) || null);

  if (!selected || !planes.some(a => a.hex === selected)) {
    selected = planes.find(a => a.pos)?.hex ??
      planes[0]?.hex ??
      null;
  }

  refresh();
}

// Status aktualności danych

function setStatus() {
  const age = lastUpdated === null
    ? null
    : Date.now() - lastUpdated;

  const live =
    mode === "feed" &&
    feedState === "ok" &&
    age !== null &&
    age >= -30000 &&
    age < STALE_MS;

  $("status").classList.toggle("live", live);

  $("status").querySelector("span").textContent =
    mode === "snapshot" ? "Odczyt archiwalny" :
    mode === "file" ? "Plik wczytany" :
    feedState === "loading" ? "Łączenie z radarem" :
    feedState === "error" ? "Błąd połączenia" :
    live ? "Dane aktualne" : "Dane nieaktualne";

  $("sourceLabel").textContent =
    mode === "snapshot" ? "Zapis z odbiornika · 20.12.2026" :
    mode === "file" ? "Wczytany plik JSON" :
    feedUrl === DEFAULT_FEED ? "Stacja ADS-B · Szymanów" :
    "Źródło zewnętrzne";

  $("updated").textContent = lastUpdated
    ? dateformat.format(lastUpdated)
    : "—";

  $("freshness").textContent =
    mode === "snapshot" ? "Dane ze zrzutu ekranu, nie na żywo" :
    mode === "file" ? "Ręczny odczyt" :
    feedState === "loading" ? "Oczekiwanie na dane" :
    feedState === "error"
      ? (lastUpdated
        ? "Ostatni poprawny odczyt"
        : "Brak danych z odbiornika")
      : live
        ? "Odświeżanie co 10 s"
        : "Brak świeżego odczytu";
}

// Aktualizacja statystyk

function refresh() {
  $("total").textContent = planes.length;
  $("positioned").textContent = planes.filter(a => a.pos).length;
  $("unpositioned").textContent = planes.filter(a => !a.pos).length;

  const maxD = Math.max(
    -1,
    ...planes.filter(a => a.pos).map(a => a.distance)
  );

  const maxA = Math.max(
    -1,
    ...planes.filter(a => a.altitude !== null).map(a => a.altitude)
  );

  $("maxdist").innerHTML =
    maxD >= 0
      ? fmt(maxD) + ' <span class="unit">km</span>'
      : "—";

  $("maxalt").innerHTML =
    maxA >= 0
      ? fmt(maxA) + ' <span class="unit">ft</span>'
      : "—";

  $("maxaltmetric").textContent =
    maxA >= 0
      ? fmt(maxA * .3048) + " m (barometryczne)"
      : "Brak odczytu";

  $("mapcount").textContent =
    planes.filter(a => a.pos).length +
    " z " +
    planes.length +
    " samolotów z pozycją";

  if (
    mode === "feed" &&
    lastUpdated === null &&
    feedState !== "ok"
  ) {
    for (const id of ["total", "positioned", "unpositioned"]) {
      $(id).textContent = "—";
    }

    $("mapcount").textContent = "Oczekiwanie na dane";
  }

  setStatus();
  renderTable();
  renderDetail();
  draw();
}

// Filtrowanie i sortowanie

function getVisible() {
  const term = $("search").value.trim().toUpperCase();
  const f = $("filter").value;
  const s = $("sort").value;

  return planes
    .filter(a =>
      (
        !term ||
        [a.callsign, a.hex, a.flight, a.registration]
          .some(v => v.toUpperCase().includes(term))
      ) &&
      (
        f === "all" ||
        f === "position" && a.pos ||
        f === "no-position" && !a.pos
      )
    )
    .sort((a, b) =>
      s === "distance"
        ? (a.distance ?? Infinity) - (b.distance ?? Infinity)
        : s === "altitude"
          ? (b.altitude ?? -Infinity) - (a.altitude ?? -Infinity)
          : s === "speed"
            ? (b.speed ?? -Infinity) - (a.speed ?? -Infinity)
            : (a.callsign || a.hex).localeCompare(b.callsign || b.hex)
    );
}

function select(hex, focusMap = false) {
  selected = hex;

  const a = planes.find(p => p.hex === hex);

  if (focusMap && a?.pos) {
    view.lat = a.lat;
    view.lon = a.lon;
    view.zoom = Math.max(view.zoom, 8);
    drawTiles();
  }

  renderTable();
  renderDetail();
  draw();
}

// Tabela samolotów

function renderTable() {
  const rows = getVisible();

  $("tablecount").textContent =
    rows.length + " / " + planes.length + " samolotów";

  $("rows").innerHTML = rows.length
    ? rows.map(a => `
      <tr tabindex="0"
          data-hex="${esc(a.hex)}"
          class="${a.hex === selected ? "selected" : ""}"
          aria-label="Pokaż szczegóły ${esc(a.callsign || a.hex)}">

        <td>
          <strong>${esc(a.callsign || a.flight || "Bez callsign")}</strong>
          <small>${esc(a.hex)}</small>
        </td>

        <td>
          <span class="dot ${a.pos ? "yes" : ""}"></span>
          ${a.pos ? "GPS" : "Brak"}
        </td>

        <td style="color:${band(a)}">
          ${fmt(a.altitude)}${a.altitude === null ? "" : " ft"}
        </td>

        <td>
          ${fmt(a.speed)}${a.speed === null ? "" : " kt"}
        </td>

        <td>
          ${fmt(a.heading)}${a.heading === null ? "" : "°"}
        </td>

        <td>
          ${a.vertical === null
            ? "—"
            : (a.vertical > 0 ? "+" : "") +
              fmt(a.vertical) + " ft/min"}
        </td>

        <td>
          ${fmt(a.distance)}${a.distance === null ? "" : " km"}
        </td>

        <td>${esc(a.squawk || "—")}</td>
        <td>${a.time ? timeformat.format(a.time) : "—"}</td>

      </tr>
    `).join("")
    : '<tr><td colspan="9" class="muted">Brak samolotów spełniających kryteria.</td></tr>';

  $("rows").querySelectorAll("tr[data-hex]").forEach(r => {
    r.addEventListener("click", () => select(r.dataset.hex));

    r.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select(r.dataset.hex);
      }
    });
  });
}

// Panel szczegółów samolotu

function renderDetail() {
  const a = planes.find(p => p.hex === selected);

  $("clear").hidden = !a;

  if (!a) {
    $("details").innerHTML = `
      <div class="empty">
        <strong>Wybierz samolot</strong>
        Dotknij symbolu na mapie lub wiersza w tabeli,
        aby odczytać wszystkie dostępne parametry.
      </div>
    `;
    return;
  }

  const spec = (l, v) =>
    '<div><dt>' + esc(l) + '</dt><dd>' +
    esc(v ?? "—") + '</dd></div>';

  const val = (v, unit, d = 0) =>
    v === null ? "—" : fmt(v, d) + " " + unit;

  $("details").innerHTML = `
    <div class="detail-name">
      <div>
        <h2>${esc(a.callsign || a.flight || a.hex)}</h2>
        <p>ICAO ${esc(a.hex)}</p>
      </div>

      <span class="plane-badge ${a.pos ? "" : "missing"}">
        ${a.pos ? "GPS" : "Bez GPS"}
      </span>
    </div>

    <div class="detail-hero">
      <div>
        <span>Wysokość</span>
        <strong style="color:${band(a)}">
          ${val(a.altitude, "ft")}
        </strong>
        <small>
          ${val(a.altitude === null ? null : a.altitude * .3048, "m")}
        </small>
      </div>

      <div>
        <span>Prędkość</span>
        <strong>${val(a.speed, "kt")}</strong>
        <small>
          ${val(a.speed === null ? null : a.speed * 1.852, "km/h")}
        </small>
      </div>
    </div>

    <dl class="specs">
      ${spec("Kurs", a.heading === null ? "—" : fmt(a.heading) + "°")}
      ${spec("Wznoszenie / opadanie", val(a.vertical, "ft/min"))}
      ${spec("Odległość od Szymanowa", val(a.distance, "km", 1))}
      ${spec("Szerokość", a.pos ? fmt(a.lat, 4) + "°" : "—")}
      ${spec("Długość", a.pos ? fmt(a.lon, 4) + "°" : "—")}
      ${spec("Squawk", a.squawk || "—")}
      ${spec("Stan", a.ground === null ? "—" : a.ground ? "Na ziemi" : "W powietrzu")}
      ${spec("Ostatni sygnał", a.time ? timeformat.format(a.time) : "—")}
    </dl>

    <details class="extra">
      <summary>Informacje dodatkowe</summary>
      <dl class="specs">
        ${spec("Numer lotu", a.flight || "—")}
        ${spec("Typ", a.type || "—")}
        ${spec("Rejestracja", a.registration || "—")}
        ${spec("Wylot", a.origin || "—")}
        ${spec("Cel", a.destination || "—")}
        ${spec("Źródło", a.source || "—")}
        ${a.messages != null ? spec("Wiadomości", a.messages) : ""}
        ${a.rssi != null ? spec("RSSI", val(a.rssi, "dBFS", 1)) : ""}
        ${a.seen != null ? spec("Od ostatniego odbioru", val(a.seen, "s", 1)) : ""}
      </dl>
    </details>

    ${a.pos
      ? '<div class="detail-actions"><button class="button secondary" id="locate">⌖ Pokaż na mapie</button></div>'
      : '<p class="extra">Odbiornik wykrył transponder, ale nie otrzymał współrzędnych.</p>'}
  `;

  $("locate")?.addEventListener("click", () => {
    select(a.hex, true);
    $("map").scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
  });
}

// Silnik mapy

const map = $("map");
const tiles = $("tiles");
const canvas = $("canvas");
const ctx = canvas.getContext("2d");

let view = {...center, zoom: 8};
let size = {w: 0, h: 0};
let tileCache = new Map();
let hit = [];
let showRings = true;
let drag = null;

const clamp = (v, l, h) => Math.max(l, Math.min(h, v));

function world(pos, z = view.zoom) {
  const n = 256 * 2 ** z;
  const lat = clamp(pos.lat, -85.051, 85.051) * Math.PI / 180;

  return {
    x: (pos.lon + 180) / 360 * n,
    y: (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n
  };
}

function unworld(p, z = view.zoom) {
  const n = 256 * 2 ** z;

  return {
    lon: p.x / n * 360 - 180,
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y / n))) *
      180 / Math.PI
  };
}

function screen(p) {
  const w = world(p);
  const c = world(view);

  return {
    x: w.x - c.x + size.w / 2,
    y: w.y - c.y + size.h / 2
  };
}

function resize() {
  size = {
    w: map.clientWidth,
    h: map.clientHeight
  };

  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = size.w * dpr;
  canvas.height = size.h * dpr;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  drawTiles();
  draw();
}

// Podkład OpenStreetMap

function drawTiles() {
  if (!size.w) return;

  const c = world(view);
  const x0 = c.x - size.w / 2;
  const y0 = c.y - size.h / 2;
  const z = view.zoom;
  const n = 2 ** z;
  const keys = new Set();

  for (
    let tx = Math.floor(x0 / 256);
    tx <= Math.floor((x0 + size.w) / 256);
    tx++
  ) {
    for (
      let ty = Math.floor(y0 / 256);
      ty <= Math.floor((y0 + size.h) / 256);
      ty++
    ) {
      if (ty < 0 || ty >= n) continue;

      const key = z + "/" + tx + "/" + ty;
      keys.add(key);

      let im = tileCache.get(key);

      if (!im) {
        im = document.createElement("img");
        im.alt = "";
        im.draggable = false;

        im.src =
          "https://tile.openstreetmap.org/" +
          z + "/" +
          ((tx % n + n) % n) + "/" +
          ty + ".png";

        im.addEventListener("load", () => {
          im.dataset.loaded = "true";
          draw();
        });

        im.addEventListener("error", () => {
          im.style.visibility = "hidden";
          draw();
        });

        tiles.append(im);
        tileCache.set(key, im);
      }

      im.style.left = Math.round(tx * 256 - x0) + "px";
      im.style.top = Math.round(ty * 256 - y0) + "px";
    }
  }

  for (const [key, im] of tileCache) {
    if (!keys.has(key)) {
      im.remove();
      tileCache.delete(key);
    }
  }

  const kmPerPx =
    156.54303392 *
    Math.cos(view.lat * Math.PI / 180) /
    2 ** z;

  const scale = kmPerPx * 100;

  const k = [1,2,5,10,20,50,100,200,500]
    .filter(v => v <= scale)
    .pop() || 1;

  $("scale").style.width = Math.round(k / kmPerPx) + "px";
  $("scale").textContent = k + " km";
}

const cities = [
  ["Wrocław",51.1079,17.0385],
  ["Poznań",52.4064,16.9252],
  ["Leszno",51.8403,16.5749],
  ["Kalisz",51.7673,18.0853],
  ["Ostrów Wlkp.",51.655,17.806],
  ["Opole",50.6751,17.9213],
  ["Legnica",51.207,16.155],
  ["Lubin",51.400,16.201],
  ["Głogów",51.663,16.084],
  ["Zielona Góra",51.936,15.506],
  ["Trzebnica",51.305,17.063],
  ["Oleśnica",51.213,17.39],
  ["Milicz",51.53,17.28],
  ["Świdnica",50.843,16.488],
  ["Wałbrzych",50.771,16.284],
  ["Kępno",51.279,17.989],
  ["Rawicz",51.609,16.858],
  ["Brzeg",50.86,17.47],
  ["Syców",51.31,17.72],
  ["Namysłów",51.075,17.722]
];

function canvasText(
  t, x, y,
  color = "#b5c5d3",
  font = "12px system-ui",
  align = "center"
) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#10202b";
  ctx.strokeText(t, x, y);
  ctx.fillStyle = color;
  ctx.fillText(t, x, y);
}

function dest(p, k, b) {
  const r = Math.PI / 180;
  const a = k / 6371;
  const lat = p.lat * r;
  const lon = p.lon * r;

  const l = Math.asin(
    Math.sin(lat) * Math.cos(a) +
    Math.cos(lat) * Math.sin(a) * Math.cos(b * r)
  );

  return {
    lat: l / r,
    lon: (
      lon + Math.atan2(
        Math.sin(b * r) * Math.sin(a) * Math.cos(lat),
        Math.cos(a) - Math.sin(lat) * Math.sin(l)
      )
    ) / r
  };
}

// Rysowanie warstwy radarowej

function draw() {
  if (!size.w) return;

  ctx.clearRect(0, 0, size.w, size.h);
  hit = [];

  ctx.strokeStyle = "#99bad412";
  ctx.lineWidth = 1;

  const lo = unworld({
    x: world(view).x - size.w / 2,
    y: world(view).y + size.h / 2
  });

  const hi = unworld({
    x: world(view).x + size.w / 2,
    y: world(view).y - size.h / 2
  });

  const step = view.zoom >= 10 ? .25 : view.zoom >= 8 ? .5 : 2;

  for (
    let a = Math.ceil(lo.lat / step) * step;
    a <= hi.lat;
    a += step
  ) {
    const p = screen({lat: a, lon: 0});
    ctx.beginPath();
    ctx.moveTo(0, p.y);
    ctx.lineTo(size.w, p.y);
    ctx.stroke();
  }

  for (
    let a = Math.ceil(lo.lon / step) * step;
    a <= hi.lon;
    a += step
  ) {
    const p = screen({lat: 0, lon: a});
    ctx.beginPath();
    ctx.moveTo(p.x, 0);
    ctx.lineTo(p.x, size.h);
    ctx.stroke();
  }

  if (![...tileCache.values()].some(im => im.dataset.loaded === "true")) {
    for (const [name, lat, lon] of cities) {
      const p = screen({lat, lon});

      if (
        p.x < 0 || p.y < 0 ||
        p.x > size.w || p.y > size.h
      ) continue;

      ctx.fillStyle = "#a5bbce";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();

      canvasText(name, p.x, p.y - 10, "#9db0bf", "11px system-ui");
    }
  }

  const base = screen(center);

  if (showRings) {
    for (const k of [50,100,150]) {
      ctx.beginPath();

      for (let b = 0; b <= 360; b += 4) {
        const p = screen(dest(center, k, b));

        if (b === 0) {
          ctx.moveTo(p.x, p.y);
        } else {
          ctx.lineTo(p.x, p.y);
        }
      }

      ctx.closePath();
      ctx.strokeStyle = "#65ddd95e";
      ctx.setLineDash([6,6]);
      ctx.stroke();
      ctx.setLineDash([]);

      const p = screen(dest(center, k, 270));

      canvasText(
        k + " km",
        p.x + 12,
        p.y - 8,
        "#71d9ce",
        "11px system-ui",
        "left"
      );
    }
  }

  ctx.fillStyle = "#5eead4";
  ctx.strokeStyle = "#122b39";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(base.x, base.y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  canvasText(
    "Szymanów",
    base.x + 9,
    base.y + 14,
    "#85efdd",
    "bold 12px system-ui",
    "left"
  );

  const ordered = getVisible()
    .filter(a => a.pos)
    .sort((a, b) =>
      Number(a.hex === selected) - Number(b.hex === selected)
    );

  for (const a of ordered) {
    const p = screen(a);

    if (
      p.x < -20 || p.y < -20 ||
      p.x > size.w + 20 || p.y > size.h + 20
    ) continue;

    const active = a.hex === selected;

    if (active) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = "#5eead420";
      ctx.fill();
      ctx.strokeStyle = "#5eead4";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((a.heading ?? 0) * Math.PI / 180);

    ctx.fillStyle = band(a);
    ctx.strokeStyle = "#0a1524";
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(0,-12);
    ctx.lineTo(3,-4);
    ctx.lineTo(12,2);
    ctx.lineTo(12,5);
    ctx.lineTo(3,2);
    ctx.lineTo(3,8);
    ctx.lineTo(6,11);
    ctx.lineTo(6,13);
    ctx.lineTo(0,10);
    ctx.lineTo(-6,13);
    ctx.lineTo(-6,11);
    ctx.lineTo(-3,8);
    ctx.lineTo(-3,2);
    ctx.lineTo(-12,5);
    ctx.lineTo(-12,2);
    ctx.lineTo(-3,-4);
    ctx.closePath();

    ctx.fill();
    ctx.stroke();
    ctx.restore();

    canvasText(
      a.callsign || a.hex,
      p.x + 15,
      p.y - 13,
      active ? "#6ff0dc" : "#f2eafb",
      active ? "bold 13px system-ui" : "600 11px system-ui",
      "left"
    );

    hit.push({x:p.x, y:p.y, hex:a.hex});
  }
}

// Sterowanie mapą

function setZoom(z, anchor) {
  z = clamp(z, 5, 13);

  if (z === view.zoom) return;

  const target = anchor
    ? unworld({
        x: world(view).x + anchor.x - size.w / 2,
        y: world(view).y + anchor.y - size.h / 2
      })
    : null;

  view.zoom = z;

  if (target) {
    const p = world(target);

    Object.assign(view, unworld({
      x: p.x - anchor.x + size.w / 2,
      y: p.y - anchor.y + size.h / 2
    }));
  }

  drawTiles();
  draw();
}

function fit() {
  const located = planes.filter(a => a.pos);

  if (!located.length) {
    home();
    return;
  }

  const all = [center, ...located];

  const minLat = Math.min(...all.map(a => a.lat));
  const maxLat = Math.max(...all.map(a => a.lat));
  const minLon = Math.min(...all.map(a => a.lon));
  const maxLon = Math.max(...all.map(a => a.lon));

  view.lat = (minLat + maxLat) / 2;
  view.lon = (minLon + maxLon) / 2;

  for (let z = 12; z >= 5; z--) {
    const a = world({lat:minLat, lon:minLon}, z);
    const b = world({lat:maxLat, lon:maxLon}, z);

    if (
      Math.abs(a.x - b.x) < size.w * .72 &&
      Math.abs(a.y - b.y) < size.h * .72
    ) {
      view.zoom = z;
      break;
    }
  }

  drawTiles();
  draw();
}

function home() {
  view = {...center, zoom:8};
  drawTiles();
  draw();
}

map.addEventListener("pointerdown", e => {
  if (e.target.closest("button,a")) return;

  map.setPointerCapture(e.pointerId);

  drag = {
    x: e.clientX,
    y: e.clientY,
    c: world(view),
    moved: false
  };

  map.classList.add("dragging");
});

map.addEventListener("pointermove", e => {
  if (!drag) return;

  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;

  if (Math.abs(dx) + Math.abs(dy) > 4) {
    drag.moved = true;
  }

  if (drag.moved) {
    const p = unworld({
      x: drag.c.x - dx,
      y: drag.c.y - dy
    });

    view.lat = clamp(p.lat, -80, 80);
    view.lon = ((p.lon + 540) % 360) - 180;

    drawTiles();
    draw();
  }
});

map.addEventListener("pointerup", e => {
  if (!drag) return;

  if (!drag.moved) {
    const b = map.getBoundingClientRect();
    const x = e.clientX - b.left;
    const y = e.clientY - b.top;

    const a = hit.slice().reverse()
      .find(p => Math.hypot(p.x - x, p.y - y) < 20);

    if (a) select(a.hex);
  }

  drag = null;
  map.classList.remove("dragging");
});

map.addEventListener("pointercancel", () => {
  drag = null;
  map.classList.remove("dragging");
});

map.addEventListener("wheel", e => {
  e.preventDefault();

  const r = map.getBoundingClientRect();

  setZoom(
    view.zoom + (e.deltaY < 0 ? 1 : -1),
    {
      x:e.clientX - r.left,
      y:e.clientY - r.top
    }
  );
}, {passive:false});

$("zoomIn").onclick = () => setZoom(view.zoom + 1);
$("zoomOut").onclick = () => setZoom(view.zoom - 1);
$("home").onclick = home;
$("fit").onclick = fit;

$("rings").onclick = () => {
  showRings = !showRings;

  $("rings").classList.toggle("active", showRings);
  $("rings").setAttribute("aria-pressed", showRings);

  document.querySelector(".map-caption").style.display =
    showRings ? "" : "none";

  draw();
};

$("clear").onclick = () => {
  selected = null;
  renderDetail();
  renderTable();
  draw();
};

for (const id of ["search","filter","sort"]) {
  $(id).addEventListener(
    id === "search" ? "input" : "change",
    () => {
      renderTable();
      draw();
    }
  );
}

// Automatyczne połączenie z Cloudflare

function stopFeed() {
  clearInterval(interval);

  interval = null;
  feedGeneration++;
  pending = false;
  feedUrl = "";
}

async function fetchFeed(gen = feedGeneration) {
  if (pending || !feedUrl || document.hidden) return;

  pending = true;

  try {
    const u = new URL(feedUrl);

    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.search
    ) {
      throw Error("Podaj adres HTTPS bez poświadczeń i parametrów.");
    }

    const res = await fetch(u, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(8000)
    });

    if (!res.ok) {
      throw Error("HTTP " + res.status);
    }

    const raw = await res.json();

    if (gen !== feedGeneration) return;

    if (
      feedUrl === DEFAULT_FEED &&
      (
        !raw ||
        typeof raw !== "object" ||
        !dateValue(raw.updated) ||
        !raw.flights ||
        typeof raw.flights !== "object" ||
        Array.isArray(raw.flights)
      )
    ) {
      throw Error("Nieprawidłowy format danych radaru.");
    }

    feedState = "ok";

    readSource(raw, "feed");

    $("sourceMessage").textContent =
      "Połączono. Odświeżanie co 10 sekund.";

  } catch (e) {
    if (gen !== feedGeneration) return;

    feedState = "error";

    $("sourceMessage").textContent =
      "Nie udało się pobrać danych: " +
      e.message +
      ". Kolejna próba za kilka sekund.";

    setStatus();

  } finally {
    if (gen === feedGeneration) {
      pending = false;
    }
  }
}

function startFeed(url) {
  stopFeed();

  feedUrl = url.trim();

  if (!feedUrl) {
    feedUrl = DEFAULT_FEED;
  }

  $("feedUrl").value = feedUrl;

  mode = "feed";
  planes = [];
  selected = null;
  lastUpdated = null;
  feedState = "loading";

  $("sourceMessage").textContent =
    "Łączenie z API...";

  refresh();

  interval = setInterval(() => {
    if (document.hidden) return;

    setStatus();
    fetchFeed();

  }, REFRESH_MS);

  fetchFeed();
}

// Ustawienia źródła danych

$("sourceOpen").onclick = () => {
  $("sourceDialog").showModal();
};

$("connect").onclick = () => {
  startFeed($("feedUrl").value);
  $("sourceDialog").close();
};

// Wznowienie odczytu po powrocie do karty

document.addEventListener("visibilitychange", () => {
  if (
    !document.hidden &&
    mode === "feed" &&
    feedUrl
  ) {
    setStatus();
    fetchFeed();
  }
});

// Opcjonalny odczyt archiwalny

$("snapshot").onclick = () => {
  stopFeed();

  readSource(snapshot, "snapshot");

  $("sourceMessage").textContent =
    "Przywrócono zapis z odbiornika.";

  fit();
  $("sourceDialog").close();
};

// Opcjonalny ręczny import JSON

$("file").onchange = async e => {
  try {
    const file = e.target.files[0];

    if (!file) return;

    const raw = JSON.parse(await file.text());

    readSource(raw, "file");

    stopFeed();
    fit();

    $("sourceMessage").textContent =
      "Plik wczytany.";

    $("sourceDialog").close();

  } catch (err) {
    $("sourceMessage").textContent = err.message;
  }

  e.target.value = "";
};

// Automatyczne uruchomienie radaru

new ResizeObserver(resize).observe(map);

resize();

startFeed(DEFAULT_FEED);
