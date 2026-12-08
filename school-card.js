/*
 * School Card – karta „Szkoła” dla Home Assistant
 * https://github.com/Webdroonix/ha-school-card (MIT)
 *
 * Plan lekcji z dowolnego kalendarza (Librus, EduPage, Vulcan, Google…), zastępstwa nałożone na plan,
 * najbliższy sprawdzian, szczęśliwy numerek, odliczanie do lekcji / końca przerwy.
 */
const SC_VERSION = "1.0.3";

const SC_T = {
  pl: {
    title: "Szkoła", today: "Dziś", tomorrow: "Jutro", days: ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"],
    months: ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"],
    next: "Następna lekcja", now: "Teraz", in: "za", min: "min", h: "h", ends_in: "do końca", break_until: "Przerwa do",
    no_lessons: "Brak lekcji w najbliższych dniach 🎉", subs: "Zastępstwa", no_subs: "Bez zastępstw", lucky: "Szczęśliwy numerek",
    exam: "Najbliższy sprawdzian", no_exam: "Brak sprawdzianów", cancelled: "odwołana", replaces: "zastępuje", room: "sala",
    group: "grupa", whole_day: "cały dzień", after_school: "Koniec lekcji na dziś 🎉", loading: "Wczytuję plan…", lesson: "lekcja",
    in_days: (n) => (n === 0 ? "dziś" : n === 1 ? "jutro" : `za ${n} dni`),
  },
  en: {
    title: "School", today: "Today", tomorrow: "Tomorrow", days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    next: "Next lesson", now: "Now", in: "in", min: "min", h: "h", ends_in: "left", break_until: "Break until",
    no_lessons: "No lessons in the coming days 🎉", subs: "Substitutions", no_subs: "No changes", lucky: "Lucky number",
    exam: "Next test", no_exam: "No tests", cancelled: "cancelled", replaces: "covered by", room: "room",
    group: "group", whole_day: "all day", after_school: "No more lessons today 🎉", loading: "Loading timetable…", lesson: "lesson",
    in_days: (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`),
  },
};

const pad = (n) => String(n).padStart(2, "0");
const hm = (d) => `${d.getHours()}:${pad(d.getMinutes())}`;
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const toMin = (t) => { const [a, b] = String(t).split(":").map(Number); return a * 60 + (b || 0); };

/** Rozszyfrowanie wpisu z kalendarza (np. Librus: "🔴 [Sprawdzian] matematyka", "Kowalski Jan (3A Tech-p 2)"). */
function decodeLesson(ev, cfg) {
  const raw = ev.summary || "";
  const tag = (raw.match(/\[([^\]]+)\]/) || [])[1] || "";
  let subject = raw.includes("]") ? raw.replace(/^.*\]\s*/, "") : raw.replace(/^[^\p{L}\d]+/u, "");
  subject = cap(subject.trim());
  let loc = (ev.location || "").trim();
  if (!loc && ev.description) loc = (ev.description.match(/Nauczyciel(?: i sala)?:\s*([^\n]+)/) || [])[1] || "";
  loc = loc.replace(/^[^\s(]+-\s*/, "").trim(); // "teoria- Kowalski Jan" -> "Kowalski Jan"
  const grpRaw = (loc.match(/\(([^)]*)\)/) || [])[1] || "";
  let teacher = loc.replace(/\s*\(.*\)/, "").trim();
  if (cfg.teacher_format !== "as_is" && teacher.split(" ").length >= 2 && cfg.teacher_format !== "first_last") {
    const p = teacher.split(" ");
    teacher = p.slice(1).join(" ") + " " + p[0];
  }
  const code = grpRaw ? grpRaw.split(" ").pop() : "";
  const gmap = cfg.group_names || {};
  const group = !code ? "" : gmap[code] ?? (/^\d+$/.test(code) ? `${SC_T[cfg._lang].group} ${code}` : "");
  const st = new Date(ev.start.dateTime || ev.start.date || ev.start), en = new Date(ev.end.dateTime || ev.end.date || ev.end);
  return { start: st, end: en, day: ymd(st), subject, tag, teacher, group, raw };
}

class SchoolCard extends HTMLElement {
  static getStubConfig(hass) {
    const cal = Object.keys(hass.states).find((e) => e.startsWith("calendar.") && /plan|lekc|timetable|schedule/.test(e)) || "calendar.plan_lekcji";
    return { plan_calendar: cal };
  }
  setConfig(c) {
    if (!c.plan_calendar) throw new Error("school-card: podaj 'plan_calendar' (kalendarz z planem lekcji)");
    this._cfg = { days: 2, show_tiles: true, glass: true, ...c };
    this._events = null; this._fetchedAt = 0; this._fetchedDay = "";
    if (this.shadowRoot) this._render();
  }
  set hass(h) {
    this._hass = h;
    this._cfg._lang = ((this._cfg.language || h.locale?.language || h.language || "pl").slice(0, 2) === "pl") ? "pl" : "en";
    const now = Date.now();
    if (!this._events || now - this._fetchedAt > 10 * 60000 || this._fetchedDay !== ymd(new Date())) this._fetch();
    this._render();
  }
  connectedCallback() { this._tick = setInterval(() => this._render(), 30000); }
  disconnectedCallback() { clearInterval(this._tick); }
  getCardSize() { return 8; }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: "auto" }; }
  _t(k) { return SC_T[this._cfg._lang][k]; }
  _st(id) { return id ? this._hass.states[id] : undefined; }

  async _fetch() {
    if (this._loading) return;
    this._loading = true;
    this._fetchedAt = Date.now(); this._fetchedDay = ymd(new Date());
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 10 * 86400000);
    const q = `?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
    try {
      const ev = await this._hass.callApi("GET", `calendars/${this._cfg.plan_calendar}${q}`);
      this._events = ev.map((e) => decodeLesson(e, this._cfg)).sort((a, b) => a.start - b.start);
      if (this._cfg.exams_calendar) {
        const ex = await this._hass.callApi("GET", `calendars/${this._cfg.exams_calendar}${q.replace(start.toISOString(), start.toISOString())}`);
        this._exams = ex.map((e) => ({ date: new Date(e.start.dateTime || e.start.date), title: e.summary || "" }));
      }
    } catch (e) {
      this._error = String(e?.message || e);
      this._events = this._events || [];
    }
    this._loading = false;
    this._render();
  }

  _subs() {
    const out = [];
    (this._cfg.substitutions || []).forEach((id) => {
      const s = this._st(id);
      const d = s?.attributes?.data;
      (s?.attributes?.lekcje || []).forEach((it) => d && out.push({ ...it, data: d }));
    });
    return out;
  }
  _subFor(l, subs) {
    const lm = l.start.getHours() * 60 + l.start.getMinutes();
    return subs.find((z) => {
      if (z.data !== l.day || !z.godziny) return false;
      const [a, b] = z.godziny.split("-");
      return toMin(a) <= lm && lm < toMin(b);
    });
  }
  _exam() {
    const today = ymd(new Date());
    const ent = this._st(this._cfg.exams_entity);
    if (ent?.attributes?.zdarzenia) {
      const z = ent.attributes.zdarzenia.filter((x) => x.data >= today && x.rodzaj !== "dzien_wolny").sort((a, b) => (a.data < b.data ? -1 : 1))[0];
      if (z) return { date: new Date(z.data + "T00:00"), title: `${z.tytul}: ${cap(z.przedmiot || "")}`, lesson: z.numer_lekcji };
    }
    if (this._exams) {
      const z = this._exams.filter((x) => ymd(x.date) >= today && /sprawdz|kartk|test|egzam|exam|quiz|klasówk/i.test(x.title)).sort((a, b) => a.date - b.date)[0];
      if (z) return { date: z.date, title: z.title.replace(/^.*\]\s*/, "") };
    }
    return null;
  }
  _dayLabel(dayStr) {
    const d = new Date(dayStr + "T12:00"), t = new Date(); t.setHours(12, 0, 0, 0);
    const diff = Math.round((d - t) / 86400000);
    return diff === 0 ? this._t("today") : diff === 1 ? this._t("tomorrow") : this._t("days")[d.getDay()];
  }
  _bells() {
    if (this._cfg.bells) return this._cfg.bells.map(String);
    const set = [...new Set((this._events || []).map((l) => hm(l.start)))].sort((a, b) => toMin(a) - toMin(b));
    return set;
  }

  _render() {
    if (!this._hass || !this._cfg) return;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const c = this._cfg, now = new Date(), today = ymd(now);
    const L = this._events;
    const subs = this._subs();
    const bells = this._bells();
    const glass = c.glass ? `background: linear-gradient(135deg, rgba(255,255,255,.14), rgba(255,255,255,.03) 50%, rgba(255,255,255,.08)),
      color-mix(in srgb, var(--primary-background-color, #1c1c1e) 72%, rgba(255,255,255,.22));
      backdrop-filter: blur(30px) saturate(160%); -webkit-backdrop-filter: blur(30px) saturate(160%);
      border: 1px solid rgba(255,255,255,.22); box-shadow: inset 0 1px 1px rgba(255,255,255,.35), 0 10px 30px rgba(0,0,0,.3); border-radius: 22px;` : "";
    let body = "";
    if (!L) body = `<div class="muted">${this._t("loading")}</div>`;
    else {
      // ---- kafelki
      const next = L.find((l) => l.end > now);
      const cur = L.find((l) => l.start <= now && now < l.end);
      if (c.show_tiles) {
        let t1 = "", s1 = "";
        if (cur) {
          const left = Math.round((cur.end - now) / 60000);
          t1 = `${this._t("now")}: ${esc(cur.subject)}`; s1 = `${left} ${this._t("min")} ${this._t("ends_in")}${cur.teacher ? " · " + esc(cur.teacher) : ""}`;
        } else if (next) {
          const mins = Math.round((next.start - now) / 60000);
          const sameDay = next.day === today;
          const prevToday = L.filter((l) => l.day === today && l.end <= now).length > 0;
          t1 = esc(next.subject);
          s1 = sameDay ? (prevToday && mins <= 30 ? `${this._t("break_until")} ${hm(next.start)} · ${mins} ${this._t("min")}` : `${this._t("in")} ${mins >= 60 ? Math.floor(mins / 60) + " " + this._t("h") + " " : ""}${mins % 60} ${this._t("min")} · ${hm(next.start)}`)
            : `${this._dayLabel(next.day)} ${hm(next.start)}${next.teacher ? " · " + esc(next.teacher) : ""}`;
        } else { t1 = this._t("no_lessons"); }
        const nSubs = subs.length;
        const ex = this._exam();
        const lucky = this._st(c.lucky_number_entity);
        const tiles = [
          { ic: "mdi:clock-outline", col: "#4fc3f7", t: t1, s: s1, lbl: cur ? "" : this._t("next") },
          c.substitutions ? { ic: "mdi:swap-horizontal-circle", col: nSubs ? "#e57373" : "#81c784", t: nSubs ? `${this._t("subs")}: ${nSubs}` : this._t("no_subs"),
            s: (c.substitutions || []).map((id) => { const s = this._st(id); return s?.attributes?.data ? `${esc(this._dayLabel(s.attributes.data))} ${esc(s.state)}` : ""; }).filter(Boolean).join(" · ") } : null,
          lucky ? { ic: "mdi:clover", col: "#ffca28", t: esc(lucky.state), s: this._t("lucky"), big: true } : null,
          (c.exams_entity || c.exams_calendar) ? { ic: "mdi:file-document-edit-outline", col: "#ef5350", t: ex ? esc(ex.title) : this._t("no_exam"),
            s: ex ? `${this._t("in_days")(Math.round((new Date(ymd(ex.date) + "T12:00") - new Date(today + "T12:00")) / 86400000))} · ${ex.date.getDate()}.${pad(ex.date.getMonth() + 1)}${ex.lesson && ex.lesson !== "unknown" ? ` · ${esc(this._t("lesson"))} ${esc(ex.lesson)}` : ""}` : "" } : null,
        ].filter(Boolean);
        body += `<div class="tiles">${tiles.map((x) => `<div class="tile"><ha-icon icon="${x.ic}" style="color:${x.col}"></ha-icon><div class="tt"><b class="${x.big ? "big" : ""}">${x.t}</b><small>${x.s || x.lbl || ""}</small></div></div>`).join("")}</div>`;
      }
      // ---- plan
      const days = [...new Set(L.map((l) => l.day))];
      const leftToday = L.some((l) => l.day === today && l.end > now);
      const show = [...(leftToday ? [today] : []), ...days.filter((d) => d > today)].slice(0, c.days);
      if (!show.length) body += `<div class="muted pad">${this._t("no_lessons")}</div>`;
      if (!leftToday && days.includes(today)) body += `<div class="muted pad">${this._t("after_school")}</div>`;
      for (const d of show) {
        const dd = new Date(d + "T12:00");
        body += `<div class="hd"><b>${this._dayLabel(d)}</b> <span class="muted">· ${this._t("days")[dd.getDay()].toLowerCase()} ${dd.getDate()} ${this._t("months")[dd.getMonth()]}</span></div>`;
        for (const l of L.filter((x) => x.day === d)) {
          const z = this._subFor(l, subs);
          const past = l.end <= now, isCur = l.start <= now && now < l.end;
          const nr = bells.indexOf(hm(l.start)) + 1;
          let zs = "";
          if (z) {
            zs = z.typ === "odwołana" ? `❌ ${this._t("cancelled")}`
              : z.typ === "zastępstwo" ? `🔁 ${esc(z.przedmiot_pelny || "")} – ${this._t("replaces")} ${esc(z.zastepca)}${z.nowa_sala ? `, ${this._t("room")} ${esc(z.nowa_sala)}` : ""}`
              : z.typ === "zmiana sali" ? `🚪 ${this._t("room")} ${esc(z.nowa_sala)}` : `✏️ ${esc(z.opis)}`;
          }
          const prog = isCur ? Math.round((100 * (now - l.start)) / (l.end - l.start)) : 0;
          body += `<div class="les${past ? " past" : ""}${isCur ? " cur" : ""}${z && z.typ === "odwołana" ? " x" : ""}">
            <span class="n">${nr > 0 ? nr : "·"}</span><span class="tm">${hm(l.start)}<small>${hm(l.end)}</small></span>
            <span class="t"><span><b class="s">${esc(l.subject)}</b>${l.tag ? ` <span class="tg">${esc(l.tag)}</span>` : ""}</span>
            <small>${esc(l.teacher)}${l.group ? " · " + esc(l.group) : ""}</small>${zs ? `<span class="zs">${zs}</span>` : ""}
            ${isCur ? `<span class="pb"><i style="width:${prog}%"></i></span>` : ""}</span></div>`;
        }
      }
      if (this._error) body += `<div class="muted pad">⚠️ ${esc(this._error)}</div>`;
    }
    const title = c.title ?? `${this._t("title")}${c.class_name ? " – " + c.class_name : ""}`;
    this.shadowRoot.innerHTML = `<style>
      ha-card { padding: 12px 12px 8px; ${glass} }
      .top { display:flex; align-items:center; gap:8px; font-weight:700; font-size:1.1em; margin:0 2px 10px; }
      .top ha-icon { color: var(--primary-color); }
      .muted { color: var(--secondary-text-color); font-size:.9em; font-weight:400 }
      .pad { padding: 4px 2px 8px; }
      .tiles { display:grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap:8px; margin-bottom:6px; }
      .tile { display:flex; align-items:center; gap:10px; padding:9px 11px; border-radius:16px; background: rgba(127,127,127,.16); min-width:0; }
      .tile ha-icon { --mdc-icon-size: 26px; flex:none; }
      .tt { display:flex; flex-direction:column; min-width:0; line-height:1.25; }
      .tt b { font-size:.95em; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
      .tt b.big { font-size:1.5em; line-height:1.1; }
      .tt small { color: var(--secondary-text-color); font-size:.8em; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
      .hd { margin: 12px 2px 6px; font-size:1.05em; }
      .les { display:flex; align-items:flex-start; gap:10px; margin:5px 0; padding:8px 10px; border-radius:14px; background: rgba(127,127,127,.14); border:1px solid transparent; }
      .les .n { min-width:20px; font-weight:700; font-size:1.15em; text-align:center; padding-top:1px; }
      .les .tm { min-width:42px; font-size:.9em; line-height:1.25; display:flex; flex-direction:column; font-variant-numeric: tabular-nums; }
      .les .tm small, .les .t small { color: var(--secondary-text-color); }
      .les .t { flex:1; min-width:0; line-height:1.3; display:flex; flex-direction:column; }
      .tg { display:inline-block; font-size:.72em; font-weight:700; padding:1px 7px; border-radius:9px; background:#e53935; color:#fff; margin-left:4px; vertical-align:middle; }
      .zs { font-size:.85em; color:#ffb74d; font-weight:600; }
      .past { opacity:.45 } .cur { border-color:#4fc3f7; background: rgba(79,195,247,.18) }
      .x .s { text-decoration: line-through; opacity:.7 } .x .zs { color:#e57373 }
      .pb { display:block; height:4px; border-radius:2px; background: rgba(127,127,127,.3); margin-top:5px; overflow:hidden }
      .pb i { display:block; height:100%; background:#4fc3f7; border-radius:2px }
      @media (max-width: 420px) { .tiles { grid-template-columns: 1fr; } }
    </style><ha-card>${c.title === "" ? "" : `<div class="top"><ha-icon icon="mdi:school-outline"></ha-icon>${esc(title)}</div>`}${body}</ha-card>`;
  }
}

if (!customElements.get("school-card")) {
  customElements.define("school-card", SchoolCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "school-card", name: "School Card (Szkoła)", description: "Plan lekcji, zastępstwa, sprawdziany i szczęśliwy numerek – Librus, EduPage, Vulcan, dowolny kalendarz", preview: false,
    documentationURL: "https://github.com/Webdroonix/ha-school-card" });
  console.info(`%c SCHOOL-CARD %c v${SC_VERSION} `, "background:#4fc3f7;color:#000;font-weight:700", "background:#333;color:#fff");
}
