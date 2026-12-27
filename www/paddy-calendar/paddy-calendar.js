const CARD_VERSION = "1.1.0";

class PaddyCalendarCard extends HTMLElement {
  setConfig(config) {
    if (!config || typeof config !== "object") {
      throw new Error("Bitte eine gültige Paddy-Kalender-Konfiguration angeben.");
    }
    this.config = {
      title: "Dein Kalender",
      entity: "calendar.paddy_calendar",
      ...config,
    };
    this._month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    this._events = [];
    this._selected = this._dateKey(new Date());
    this._loading = false;
    this._error = "";
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._initialized = true;
      this._render();
      this._loadEvents();
      return;
    }
    if (this.config.weather_entity) {
      const weather = hass.states?.[this.config.weather_entity];
      const snapshot = JSON.stringify([
        weather?.state,
        weather?.attributes?.temperature,
        weather?.attributes?.temperature_unit,
      ]);
      if (snapshot !== this._weatherSnapshot) {
        this._weatherSnapshot = snapshot;
        const stats = this.shadowRoot?.querySelector(".stats");
        if (stats) stats.outerHTML = this._statsHtml();
      }
    }
  }

  getCardSize() {
    return 7;
  }

  _dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  _safe(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
    );
  }

  _monthKey() {
    return `${this._month.getFullYear()}-${String(
      this._month.getMonth() + 1,
    ).padStart(2, "0")}`;
  }

  async _loadEvents() {
    if (!this._hass) return;
    const requestId = (this._requestId || 0) + 1;
    this._requestId = requestId;
    this._loading = true;
    this._error = "";
    this._render();
    const start = new Date(this._month.getFullYear(), this._month.getMonth(), 1);
    const end = new Date(this._month.getFullYear(), this._month.getMonth() + 1, 1);
    try {
      const response = await this._hass.callService(
        "calendar",
        "get_events",
        {
          start_date_time: start.toISOString(),
          end_date_time: end.toISOString(),
        },
        { entity_id: this.config.entity },
        false,
        true,
      );
      if (requestId !== this._requestId) return;
      const result = response?.response || response;
      this._events = result?.[this.config.entity]?.events || [];
    } catch (error) {
      if (requestId !== this._requestId) return;
      this._events = [];
      this._error =
        "Kalenderdaten konnten nicht geladen werden. Prüfe die Kalender-Entität und ihre Berechtigungen.";
      console.error("Paddy Calendar: events could not be loaded", error);
    }
    if (requestId !== this._requestId) return;
    this._loading = false;
    this._render();
  }

  _eventDate(event, key) {
    return String(event[key] || "").slice(0, 10);
  }

  _eventsForDay(day) {
    const key = this._dateKey(day);
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return this._events.filter((event) => {
      const start = this._eventDate(event, "start");
      const end = this._eventDate(event, "end");
      const allDay = !String(event.start).includes("T");
      if (allDay) return start <= key && end > key;
      return new Date(event.start) < dayEnd && new Date(event.end) > dayStart;
    });
  }

  _eventsInMonth() {
    const monthStart = new Date(this._month.getFullYear(), this._month.getMonth(), 1);
    const monthEnd = new Date(this._month.getFullYear(), this._month.getMonth() + 1, 1);
    const monthStartKey = this._dateKey(monthStart);
    const monthEndKey = this._dateKey(monthEnd);
    return this._events.filter((event) => {
      const start = this._eventDate(event, "start");
      const end = this._eventDate(event, "end");
      if (!String(event.start).includes("T")) {
        return start < monthEndKey && end > monthStartKey;
      }
      return new Date(event.start) < monthEnd && new Date(event.end) > monthStart;
    });
  }

  _selectedEvents() {
    if (!this._selected) return this._eventsInMonth();
    return this._eventsForDay(new Date(`${this._selected}T12:00:00`));
  }

  _weatherHtml() {
    const weather = this.config.weather_entity
      ? this._hass?.states?.[this.config.weather_entity]
      : null;
    if (!weather || weather.state === "unavailable" || weather.state === "unknown") {
      return "";
    }
    const temperature = weather.attributes.temperature;
    const unit = weather.attributes.temperature_unit || "°";
    const label = {
      "clear-night": "Klare Nacht",
      cloudy: "Bewölkt",
      exceptional: "Unbeständig",
      fog: "Nebelig",
      hail: "Hagel",
      lightning: "Gewitter",
      "lightning-rainy": "Gewitterregen",
      partlycloudy: "Heiter bis wolkig",
      pouring: "Starkregen",
      rainy: "Regen",
      snowy: "Schnee",
      "snowy-rainy": "Schneeregen",
      sunny: "Sonnig",
      windy: "Windig",
      "windy-variant": "Windig und wolkig",
    }[weather.state] || weather.state;
    const icon = {
      "clear-night": "☾",
      cloudy: "☁",
      fog: "≋",
      hail: "❄",
      lightning: "ϟ",
      "lightning-rainy": "⛈",
      partlycloudy: "⛅",
      pouring: "🌧",
      rainy: "☂",
      snowy: "❄",
      "snowy-rainy": "🌨",
      sunny: "☀",
      windy: "≈",
      "windy-variant": "🌬",
    }[weather.state] || "☀";
    return `<div class="weather"><span class="weather-icon">${icon}</span><span><strong>${
      temperature == null ? "Wetter" : `${this._safe(temperature)}${this._safe(unit)}`
    }</strong><small>${this._safe(label)}</small></span></div>`;
  }

  _statsHtml() {
    const todayKey = this._dateKey(new Date());
    const now = new Date();
    const todayCount = this._eventsForDay(new Date()).length;
    const next = this._events
      .filter((event) =>
        String(event.start).includes("T")
          ? new Date(event.end) > now
          : this._eventDate(event, "end") > todayKey,
      )
      .sort((a, b) => String(a.start).localeCompare(String(b.start)))[0];
    let nextLabel = "Nichts geplant";
    if (next) {
      const nextDate = this._eventDate(next, "start");
      const dateLabel =
        nextDate === todayKey
          ? "Heute"
          : new Date(`${nextDate}T12:00:00`).toLocaleDateString("de-DE", {
              day: "numeric",
              month: "short",
            });
      const timeLabel = String(next.start).includes("T")
        ? new Date(next.start).toLocaleTimeString("de-DE", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      nextLabel = timeLabel ? `${dateLabel}, ${timeLabel}` : dateLabel;
    }
    return `<div class="stats">
      <div class="stat"><span class="stat-icon pink">✦</span><span><strong>${todayCount}</strong><small>Heute</small></span></div>
      <div class="stat"><span class="stat-icon blue">↗</span><span><strong>${this._safe(nextLabel)}</strong><small>Nächster Termin</small></span></div>
      <div class="stat"><span class="stat-icon green">▦</span><span><strong>${this._eventsInMonth().length}</strong><small>Diesen Monat</small></span></div>
      ${this._weatherHtml()}
    </div>`;
  }

  _agendaHtml() {
    const events = this._selectedEvents().sort((a, b) =>
      String(a.start).localeCompare(String(b.start)),
    );
    if (!events.length) {
      return `<div class="empty"><span class="empty-icon">✧</span><strong>Ein freier Moment</strong><span>Keine Termine ${this._selected ? "an diesem Tag" : "in diesem Monat"}.</span></div>`;
    }
    return events
      .map((event) => {
        const allDay = !String(event.start).includes("T");
        const time = allDay
          ? "Ganztägig"
          : new Date(event.start).toLocaleTimeString("de-DE", {
              hour: "2-digit",
              minute: "2-digit",
            });
        const location = event.location
          ? `<span class="event-meta">⌖ ${this._safe(event.location)}</span>`
          : "";
        const description = event.description
          ? `<p class="description">${this._safe(event.description)}</p>`
          : "";
        return `<article class="event">
          <span class="event-rail"></span>
          <time>${time}</time>
          <div class="event-copy">
            <strong>${this._safe(event.summary)}</strong>
            ${description}
            ${location}
          </div>
          ${this.config.entity === "calendar.paddy_calendar" ? `<button class="delete" type="button" data-delete="${this._safe(event.uid)}" aria-label="Termin löschen">×</button>` : ""}
        </article>`;
      })
      .join("");
  }

  _render() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const title = this._safe(this.config.title);
    const monthName = this._month.toLocaleDateString("de-DE", {
      month: "long",
      year: "numeric",
    });
    const first = new Date(this._month.getFullYear(), this._month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(
      this._month.getFullYear(),
      this._month.getMonth() + 1,
      0,
    ).getDate();
    const cells = [];
    for (let index = 0; index < offset; index++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(this._month.getFullYear(), this._month.getMonth(), day));
    }
    while (cells.length % 7) cells.push(null);

    const today = this._dateKey(new Date());
    const weekdayNames = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
    const selectedTitle = this._selected
      ? new Date(`${this._selected}T12:00:00`).toLocaleDateString("de-DE", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
      : "Alle Termine im Monat";
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display:block;
          color:var(--primary-text-color,#172033);
          --pc-accent:var(--primary-color,#6b67e8);
          --pc-muted:var(--secondary-text-color,#7c8498);
          --pc-line:var(--divider-color,rgba(45,54,79,.1));
          --pc-surface:var(--secondary-background-color,#f5f6fb);
        }
        * { box-sizing:border-box; }
        .card {
          position:relative;
          overflow:hidden;
          padding:clamp(18px,4vw,30px);
          border:1px solid var(--pc-line);
          border-radius:24px;
          background:var(--ha-card-background,var(--card-background-color,#fff));
          box-shadow:0 14px 45px rgba(27,35,66,.08);
        }
        .card:before {
          position:absolute; top:-95px; right:-70px; width:240px; height:240px;
          content:""; border-radius:50%;
          background:radial-gradient(circle, color-mix(in srgb,var(--pc-accent) 15%,transparent),transparent 70%);
          pointer-events:none;
        }
        .header,.month-row,.agenda-head,.header-actions,.nav { display:flex; align-items:center; justify-content:space-between; gap:12px; }
        .header { position:relative; margin-bottom:22px; }
        .eyebrow { margin:0 0 6px; color:var(--pc-accent); font-size:11px; font-weight:800; letter-spacing:.14em; text-transform:uppercase; }
        h1 { margin:0; font-size:clamp(22px,4vw,30px); font-weight:780; letter-spacing:-.055em; line-height:1.1; }
        .subhead { margin-top:7px; color:var(--pc-muted); font-size:13px; }
        button { color:inherit; font:inherit; cursor:pointer; }
        .add {
          flex:none; border:0; border-radius:13px; padding:11px 15px;
          background:var(--pc-accent); color:#fff; font-size:13px; font-weight:750;
          box-shadow:0 5px 14px color-mix(in srgb,var(--pc-accent) 28%,transparent);
        }
        .add:hover { filter:brightness(1.06); transform:translateY(-1px); }
        .stats { display:flex; align-items:stretch; gap:10px; margin-bottom:25px; }
        .stat,.weather {
          display:flex; align-items:center; gap:10px; flex:1; min-width:0;
          padding:12px; border:1px solid var(--pc-line); border-radius:15px;
          background:color-mix(in srgb,var(--pc-surface) 76%,transparent);
        }
        .stat-icon { display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:11px; font-size:16px; }
        .pink { color:#d25a93; background:#ffedf5; }
        .blue { color:#5487d9; background:#edf4ff; }
        .green { color:#3ca47e; background:#e9f8f1; }
        .stat strong,.weather strong { display:block; overflow:hidden; font-size:14px; font-weight:760; text-overflow:ellipsis; white-space:nowrap; }
        .stat small,.weather small { display:block; margin-top:3px; color:var(--pc-muted); font-size:11px; }
        .weather { flex:1.25; }
        .weather-icon { display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:11px; background:#fff4d9; color:#e9a52d; font-size:19px; }
        .month-row { margin-bottom:11px; }
        .month { margin:0; font-size:18px; font-weight:750; letter-spacing:-.035em; text-transform:capitalize; }
        .nav { gap:5px; }
        .nav button { min-width:34px; height:34px; border:1px solid var(--pc-line); border-radius:10px; background:transparent; }
        .nav button:hover,.nav button:focus-visible { border-color:var(--pc-accent); color:var(--pc-accent); }
        .nav .today { width:auto; padding:0 11px; font-size:12px; font-weight:700; }
        .calendar { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; }
        .weekday { padding:7px 0; color:var(--pc-muted); font-size:11px; font-weight:750; text-align:center; }
        .day {
          position:relative; display:flex; min-height:clamp(48px,8vw,66px); flex-direction:column; align-items:center; gap:6px;
          border:1px solid transparent; border-radius:13px; padding:8px 3px;
          background:transparent; transition:background .16s,border-color .16s,transform .16s;
        }
        .day:hover:not(.empty) { background:var(--pc-surface); transform:translateY(-1px); }
        .day.empty { pointer-events:none; }
        .day.today .number { color:var(--pc-accent); }
        .day.today { border-color:color-mix(in srgb,var(--pc-accent) 45%,transparent); }
        .day.selected { border-color:var(--pc-accent); background:var(--pc-accent); color:#fff; }
        .day.selected .number { color:#fff; }
        .number { font-size:13px; font-weight:700; line-height:18px; }
        .dots { display:flex; justify-content:center; gap:3px; min-height:5px; }
        .dot { width:5px; height:5px; border-radius:50%; background:var(--pc-accent); }
        .selected .dot { background:#fff; }
        .agenda { margin-top:21px; padding-top:19px; border-top:1px solid var(--pc-line); }
        .agenda-head { margin-bottom:8px; }
        .agenda-head strong { font-size:15px; font-weight:750; text-transform:capitalize; }
        .count { color:var(--pc-muted); font-size:11px; white-space:nowrap; }
        .event { position:relative; display:flex; align-items:flex-start; gap:12px; padding:13px 2px; border-bottom:1px solid var(--pc-line); }
        .event-rail { width:3px; min-height:28px; flex:none; border-radius:4px; background:var(--pc-accent); }
        .event time { width:60px; flex:none; padding-top:1px; color:var(--pc-accent); font-size:12px; font-weight:750; }
        .event-copy { min-width:0; flex:1; }
        .event-copy strong { display:block; font-size:13px; font-weight:700; line-height:1.4; overflow-wrap:anywhere; }
        .description { margin:4px 0 0; color:var(--pc-muted); font-size:12px; line-height:1.45; white-space:pre-wrap; }
        .event-meta { display:block; margin-top:5px; color:var(--pc-muted); font-size:11px; }
        .delete { width:28px; height:28px; flex:none; border:0; border-radius:9px; background:transparent; color:var(--pc-muted); font-size:20px; line-height:1; }
        .delete:hover { background:#fff0f0; color:#cf5454; }
        .empty { display:flex; min-height:110px; flex-direction:column; align-items:center; justify-content:center; gap:5px; color:var(--pc-muted); text-align:center; }
        .empty strong { color:var(--primary-text-color); font-size:13px; }
        .empty span:last-child { font-size:12px; }
        .empty-icon { color:var(--pc-accent); font-size:22px; }
        .error { margin-top:12px; color:var(--error-color,#c94040); font-size:12px; }
        dialog { width:min(440px,calc(100% - 28px)); border:1px solid var(--pc-line); border-radius:20px; padding:22px; background:var(--card-background-color,#fff); color:var(--primary-text-color); box-shadow:0 24px 80px #0005; }
        dialog::backdrop { background:#10162999; backdrop-filter:blur(3px); }
        form { display:grid; gap:13px; }
        form h2 { margin:0 0 2px; font-size:20px; letter-spacing:-.04em; }
        label { display:grid; gap:6px; color:var(--pc-muted); font-size:12px; font-weight:650; }
        input,textarea { width:100%; border:1px solid var(--pc-line); border-radius:11px; padding:11px 12px; background:var(--pc-surface); color:var(--primary-text-color); font:inherit; }
        input:focus,textarea:focus { outline:2px solid color-mix(in srgb,var(--pc-accent) 35%,transparent); border-color:var(--pc-accent); }
        .fields { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
        .all-day { display:flex; align-items:center; gap:8px; }
        .all-day input { width:16px; height:16px; accent-color:var(--pc-accent); }
        .form-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:3px; }
        .form-actions button { border:0; border-radius:10px; padding:10px 13px; background:var(--pc-surface); font-size:13px; font-weight:700; }
        .form-actions .save { background:var(--pc-accent); color:#fff; }
        @media(max-width:570px) {
          .card { border-radius:19px; padding:18px 14px; }
          .header { align-items:flex-start; }
          .stats { display:grid; grid-template-columns:1fr 1fr; }
          .stat,.weather { padding:10px; }
          .month { font-size:16px; }
          .day { min-height:47px; border-radius:10px; padding:6px 2px; gap:4px; }
          .weekday { font-size:10px; }
          .event { gap:8px; }
        }
        @media(max-width:370px) { .add { padding:10px; } .header-actions { gap:6px; } }
      </style>
      <section class="card">
        <header class="header">
          <div>
            <p class="eyebrow">Dein Überblick</p>
            <h1>${title}</h1>
            <div class="subhead">${new Date().toLocaleDateString("de-DE", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}</div>
          </div>
          <div class="header-actions">
            ${this.config.entity === "calendar.paddy_calendar" ? '<button class="add" id="add" type="button">＋ Termin</button>' : ""}
          </div>
        </header>
        ${this._statsHtml()}
        <div class="month-row">
          <h2 class="month">${this._safe(monthName)}</h2>
          <nav class="nav" aria-label="Monat wechseln">
            <button id="prev" type="button" aria-label="Vorheriger Monat">‹</button>
            <button id="today" class="today" type="button">Heute</button>
            <button id="next" type="button" aria-label="Nächster Monat">›</button>
          </nav>
        </div>
        <div class="calendar" role="grid">
          ${weekdayNames.map((day) => `<div class="weekday" role="columnheader">${day}</div>`).join("")}
          ${cells
            .map((day) => {
              if (!day) return `<div class="day empty" role="gridcell"></div>`;
              const key = this._dateKey(day);
              const selected = this._selected === key;
              const events = this._eventsForDay(day);
              const dots = events
                .slice(0, 3)
                .map(() => `<span class="dot"></span>`)
                .join("");
              return `<button class="day ${key === today ? "today" : ""} ${
                selected ? "selected" : ""
              }" type="button" role="gridcell" aria-label="${day.toLocaleDateString(
                "de-DE",
                { day: "numeric", month: "long" },
              )}, ${events.length} Termine" aria-pressed="${selected}" data-day="${key}">
                <span class="number">${day.getDate()}</span><span class="dots">${dots}</span>
              </button>`;
            })
            .join("")}
        </div>
        <section class="agenda">
          <div class="agenda-head">
            <strong>${this._safe(selectedTitle)}</strong>
            <span class="count">${this._loading ? "Wird geladen …" : `${this._selectedEvents().length} Termine`}</span>
          </div>
          ${this._agendaHtml()}
          ${this._error ? `<div class="error">${this._safe(this._error)}</div>` : ""}
        </section>
      </section>
      <dialog id="dialog">
        <form id="event-form">
          <h2>Neuer Termin</h2>
          <label>Titel<input name="summary" required maxlength="120" placeholder="z. B. Zahnarzt" autocomplete="off"></label>
          <label>Datum<input name="date" type="date" required value="${this._selected || today}"></label>
          <div class="fields">
            <label>Beginn<input name="start" type="time" value="09:00" required></label>
            <label>Ende<input name="end" type="time" value="10:00" required></label>
          </div>
          <label class="all-day"><input name="all_day" type="checkbox"> Ganztägiger Termin</label>
          <label>Ort<input name="location" maxlength="160" placeholder="Optional"></label>
          <label>Notiz<textarea name="description" rows="2" maxlength="1000" placeholder="Weitere Informationen …"></textarea></label>
          <div class="form-actions">
            <button id="cancel" type="button">Abbrechen</button>
            <button class="save" type="submit">Termin speichern</button>
          </div>
        </form>
      </dialog>`;

    this.shadowRoot.querySelector("#prev").onclick = () => this._changeMonth(-1);
    this.shadowRoot.querySelector("#next").onclick = () => this._changeMonth(1);
    this.shadowRoot.querySelector("#today").onclick = () => {
      const now = new Date();
      this._month = new Date(now.getFullYear(), now.getMonth(), 1);
      this._selected = this._dateKey(now);
      this._loadEvents();
    };
    const addButton = this.shadowRoot.querySelector("#add");
    if (addButton) {
      addButton.onclick = () => this.shadowRoot.querySelector("#dialog").showModal();
    }
    this.shadowRoot.querySelector("#cancel").onclick = () =>
      this.shadowRoot.querySelector("#dialog").close();
    this.shadowRoot.querySelectorAll("[data-day]").forEach((button) => {
      button.onclick = () => {
        this._selected = button.dataset.day;
        this._render();
      };
    });
    const form = this.shadowRoot.querySelector("#event-form");
    if (form) form.onsubmit = (event) => this._createEvent(event);
    this.shadowRoot.querySelectorAll("[data-delete]").forEach((button) => {
      button.onclick = async () => {
        if (!window.confirm("Diesen Termin wirklich löschen?")) return;
        try {
          await this._hass.callService("paddy_calendar", "delete_event", {
            uid: button.dataset.delete,
          });
          await this._loadEvents();
        } catch (error) {
          window.alert(`Termin konnte nicht gelöscht werden: ${error.message || error}`);
        }
      };
    });
    this.shadowRoot.querySelector('input[name="all_day"]').onchange = (event) => {
      const start = this.shadowRoot.querySelector('input[name="start"]');
      const end = this.shadowRoot.querySelector('input[name="end"]');
      start.disabled = event.target.checked;
      end.disabled = event.target.checked;
    };
  }

  _changeMonth(delta) {
    this._month = new Date(
      this._month.getFullYear(),
      this._month.getMonth() + delta,
      1,
    );
    this._selected = null;
    this._loadEvents();
  }

  async _createEvent(event) {
    event.preventDefault();
    const form = new FormData(event.target);
    const date = form.get("date");
    const allDay = form.get("all_day") === "on";
    const serviceData = {
      summary: form.get("summary"),
      description: form.get("description"),
      location: form.get("location"),
    };
    if (allDay) {
      const day = new Date(`${date}T12:00:00`);
      const end = new Date(day);
      end.setDate(end.getDate() + 1);
      serviceData.start_date = date;
      serviceData.end_date = this._dateKey(end);
    } else {
      const start = new Date(`${date}T${form.get("start")}:00`);
      const end = new Date(`${date}T${form.get("end")}:00`);
      if (end <= start) {
        end.setDate(end.getDate() + 1);
      }
      serviceData.start_date_time = start.toISOString();
      serviceData.end_date_time = end.toISOString();
    }
    try {
      await this._hass.callService("paddy_calendar", "create_event", serviceData);
      this.shadowRoot.querySelector("#dialog").close();
      this._selected = date;
      await this._loadEvents();
    } catch (error) {
      window.alert(`Termin konnte nicht gespeichert werden: ${error.message || error}`);
    }
  }
}

customElements.define("paddy-calendar-card", PaddyCalendarCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "paddy-calendar-card",
  name: "Paddy Calendar",
  description: "Elegante Monatsübersicht mit Agenda, Terminstatistik und optionalem Wetter.",
  preview: true,
  version: CARD_VERSION,
});
