'use strict';
/* India Compliance Calendar — web UI (vanilla JS, no build step). */
(function () {
  const cal = window.IndiaComplianceCalendar;
  const els = {
    fy: document.getElementById('fy'),
    remind: document.getElementById('remind'),
    search: document.getElementById('search'),
    categories: document.getElementById('categories'),
    events: document.getElementById('events'),
    empty: document.getElementById('empty'),
    count: document.getElementById('count'),
    title: document.getElementById('list-title'),
    download: document.getElementById('download'),
  };

  let data = null;
  const activeCategories = new Set(['gst', 'tds', 'advance-tax']);

  function todayISO() {
    const d = new Date();
    return cal.toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function currentEvents() {
    const fy = Number(els.fy.value);
    const q = els.search.value.trim().toLowerCase();
    return cal.generateEvents(data, { fy, categories: [...activeCategories] })
      .filter((e) => !q
        || e.title.toLowerCase().includes(q)
        || e.period.toLowerCase().includes(q)
        || e.category.includes(q));
  }

  function render() {
    const fy = Number(els.fy.value);
    const events = currentEvents();
    const today = todayISO();
    els.title.textContent = `Due dates — ${cal.fyLabel(fy)}`;
    els.count.textContent = `${events.length} dates`;
    els.empty.hidden = events.length > 0;

    const catLabel = Object.fromEntries(data.categories.map((c) => [c.id, c.label]));
    let html = '';
    let lastMonth = '';
    for (const e of events) {
      const monthKey = e.date.slice(0, 7);
      if (monthKey !== lastMonth) {
        const [y, m] = monthKey.split('-').map(Number);
        html += `<h3 class="month">${cal.MONTH_NAMES[m - 1]} ${y}</h3>`;
        lastMonth = monthKey;
      }
      const [y, m, d] = e.date.split('-').map(Number);
      const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][
        new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
      html += `
        <article class="event${e.date < today ? ' past' : ''}">
          <div class="datebox" aria-hidden="true">
            <div class="day">${d}</div>
            <div class="mon">${cal.MONTH_SHORT[m - 1]}</div>
            <div class="dow">${dow}</div>
          </div>
          <div>
            <h3>${escapeHTML(e.title)}<span class="badge">${escapeHTML(catLabel[e.category] || e.category)}</span></h3>
            <p class="period">For ${escapeHTML(e.period)} · due ${escapeHTML(cal.formatDate(e.date))}</p>
            ${e.note ? `<p class="note">${escapeHTML(e.note)}</p>` : ''}
            ${e.notification ? `<p class="src">Notification: <a href="${escapeHTML(e.notification.url)}" rel="noopener">${escapeHTML(e.notification.name)}</a></p>` : ''}
            ${e.source ? `<p class="src">Source: <a href="${escapeHTML(e.source.url)}" rel="noopener">${escapeHTML(e.source.name)}</a></p>` : ''}
          </div>
        </article>`;
    }
    els.events.innerHTML = html;
  }

  function renderCategories() {
    els.categories.innerHTML = data.categories.map((c) => `
      <button type="button" class="chip" data-cat="${escapeHTML(c.id)}"
        aria-pressed="${activeCategories.has(c.id)}">${escapeHTML(c.label)}</button>`).join('');
    els.categories.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const id = chip.dataset.cat;
        if (activeCategories.has(id)) activeCategories.delete(id);
        else activeCategories.add(id);
        chip.setAttribute('aria-pressed', String(activeCategories.has(id)));
        render();
      });
    });
  }

  function initFY() {
    const current = cal.currentFYStartYear();
    const years = [current - 1, current, current + 1, current + 2];
    els.fy.innerHTML = years.map((y) =>
      `<option value="${y}"${y === current ? ' selected' : ''}>${cal.fyLabel(y)} (Apr ${y}–Mar ${y + 1})</option>`).join('');
  }

  function downloadICS() {
    const fy = Number(els.fy.value);
    const events = currentEvents();
    if (!events.length) return;
    const remind = els.remind.value === '' ? null : Number(els.remind.value);
    const ics = cal.toICS(events, {
      remindDaysBefore: remind,
      calendarName: `India Compliance Calendar ${cal.fyLabel(fy)}`,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `india-compliance-fy${fy}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  fetch('data/rules.json')
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((json) => {
      data = json;
      initFY();
      renderCategories();
      render();
      els.fy.addEventListener('change', render);
      els.search.addEventListener('input', render);
      els.download.addEventListener('click', downloadICS);
    })
    .catch((err) => {
      els.events.innerHTML = `<p class="empty">Could not load the rules dataset (${escapeHTML(err.message)}).
        If you opened this file directly from disk, serve the folder instead, e.g.
        <code>npx serve .</code> or <code>python3 -m http.server</code>.</p>`;
    });
})();
