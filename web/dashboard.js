/**
 * ChangeOps Console — Dashboard Controller
 * Phase 2.5: Contract Freeze + ADR-004
 *
 * Data source: Data Contract v1 (meta, kpis, timeline, table)
 * No knowledge of Excel, Python, or MockOperations.
 *
 * Contract validation runs on init. If the contract is invalid,
 * an error is logged and the dashboard does not render.
 */

(function () {
  'use strict';

  /* =========================================================
     STORAGE — safe wrappers (hotfix v1.1, SharePoint sandbox)
     ---------------------------------------------------------
     In a sandboxed frame without `allow-same-origin` (the SharePoint
     viewer renders the file at about:srcdoc), ANY access to
     window.localStorage throws a SecurityError. These wrappers keep
     the dashboard running:
       - reads fall back to null,
       - writes are ignored,
       - and the theme falls back to the default (dark).
     ========================================================= */
  var THEME_KEY = 'changeops-theme';
  var DEFAULT_THEME = 'dark';

  var _storageAvailable = null; // tri-state: null = unknown, true, false

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function isStorageAvailable() {
    if (_storageAvailable !== null) return _storageAvailable;
    try {
      var probe = '__changeops_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      _storageAvailable = true;
    } catch (e) {
      _storageAvailable = false;
    }
    return _storageAvailable;
  }

  function getPreferredTheme() {
    var stored = storageGet(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    // If storage is unavailable (sandboxed), use the default theme.
    if (!isStorageAvailable()) return DEFAULT_THEME;
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = theme === 'dark' ? '\u2600\uFE0F' : '\uD83C\uDF19';
  }

  function initTheme() {
    applyTheme(getPreferredTheme());

    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.addEventListener('click', function () {
        var current = document.documentElement.getAttribute('data-theme');
        var next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        storageSet(THEME_KEY, next);
      });
    }
  }

  /* =========================================================
     SYNC INDICATOR — shows data freshness
     ========================================================= */
  // T9: minutos desde el mtime del Excel para marcar fuente desactualizada.
  var SOURCE_STALE_MIN = 30;

  // T9b: "hace N min" — más corto y más fácil que leer fechas en el topbar.
  function _haceMin(min) {
    var n = Math.max(0, Math.round(min));
    if (n < 1) return 'recién';
    return 'hace ' + n + ' min';
  }
  function updateSyncIndicator() {
    var indicatorEl = document.getElementById('sync-indicator');
    var textEl = document.getElementById('last-update');
    if (!indicatorEl || !textEl || !DATA) return;

    var lastUpdate = new Date(DATA.meta.updatedAt);
    var diffMin = (Date.now() - lastUpdate.getTime()) / 60000;
    var isStale = diffMin > 15;

    // Update icon
    indicatorEl.className = 'sync-indicator';
    if (isStale) {
      indicatorEl.classList.add('sync-indicator--stale');
      indicatorEl.innerHTML = '<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    } else {
      indicatorEl.classList.add('sync-indicator--fresh');
      indicatorEl.innerHTML = '<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    }

    // Update text (keep existing format)
    textEl.textContent = 'Actualización: ' + _haceMin(diffMin);
    textEl.title = DATA.meta.updatedAt;

    // T8/T9: source stamp — evidencia el archivo fuente para juzgar frescura.
    // Relativo ("hace N min"); la fecha exacta queda en el tooltip.
    // Archivos viejos no traen window.AgileOpsSource: se deja el placeholder.
    var sourceEl = document.getElementById('source-stamp');
    var src = (typeof window !== 'undefined') ? window.AgileOpsSource : null;
    if (sourceEl && src && src.file) {
      var stamp = 'Fuente: ' + src.file;
      var ageMin = -1;
      if (src.mtime) {
        var mt = new Date(src.mtime).getTime();
        if (!isNaN(mt)) {
          ageMin = Math.max(0, Math.round((Date.now() - mt) / 60000));
          stamp += ' · ' + _haceMin(ageMin);
          sourceEl.title = 'Archivo del ' + src.mtime;
        }
      }
      sourceEl.textContent = stamp;
      if (ageMin >= SOURCE_STALE_MIN) {
        sourceEl.classList.add('source-stamp--stale');
        sourceEl.title = 'Fuente desactualizada (más de ' +
          SOURCE_STALE_MIN + ' min): ' + src.mtime;
        var iconWrap = document.createElement('span');
        iconWrap.innerHTML = '<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
        sourceEl.insertBefore(iconWrap.firstChild, sourceEl.firstChild);
      }
    }
  }

  /* =========================================================
     CONTRACT VALIDATOR — Data Contract v1
     ========================================================= */
  function validateContract(data) {
    var errors = [];

    if (!data || typeof data !== 'object') {
      return ['Contract is not an object'];
    }

    // meta
    if (!data.meta) {
      errors.push('Missing required field: meta');
    } else {
      if (!data.meta.updatedAt) errors.push('Missing meta.updatedAt');
      if (!data.meta.windowStart) errors.push('Missing meta.windowStart');
      if (!data.meta.windowEnd) errors.push('Missing meta.windowEnd');
    }

    // kpis
    if (!data.kpis) {
      errors.push('Missing required field: kpis');
    } else {
      if (typeof data.kpis.lateStarts !== 'number') errors.push('Missing kpis.lateStarts');
      if (typeof data.kpis.ratificationsSoon !== 'number') errors.push('Missing kpis.ratificationsSoon');
      if (typeof data.kpis.ratificationsExpired !== 'number') errors.push('Missing kpis.ratificationsExpired');
      if (typeof data.kpis.reversions !== 'number') errors.push('Missing kpis.reversions');
    }

    // timeline
    if (!data.timeline) {
      errors.push('Missing required field: timeline');
    } else if (!Array.isArray(data.timeline)) {
      errors.push('timeline must be an array');
    } else {
      data.timeline.forEach(function (group, gi) {
        if (!group.pool) errors.push('timeline[' + gi + '].pool is missing');
        if (!Array.isArray(group.bars)) {
          errors.push('timeline[' + gi + '].bars must be an array');
        } else {
          group.bars.forEach(function (bar, bi) {
            if (!bar.ticket) errors.push('timeline[' + gi + '].bars[' + bi + '].ticket is missing');
            if (typeof bar.start !== 'number') errors.push('timeline[' + gi + '].bars[' + bi + '].start must be a number (minutes)');
            if (typeof bar.duration !== 'number') errors.push('timeline[' + gi + '].bars[' + bi + '].duration must be a number (minutes)');
            if (!bar.status) errors.push('timeline[' + gi + '].bars[' + bi + '].status is missing');
          });
        }
      });
    }

    // table
    if (!data.table) {
      errors.push('Missing required field: table');
    } else if (!Array.isArray(data.table)) {
      errors.push('table must be an array');
    }

    return errors;
  }

  /* =========================================================
     DATA — Data Contract v1 + ChangeOpsActions (ADR-008)
     ========================================================= */
  var DATA = window.MockOperations ? window.MockOperations.data : null;
  var ACTIONS = window.ChangeOpsActions || null;

  // JIRA base — no ticket prefixes are hardcoded (ADR-008)
  var JIRA_BASE = 'https://bcp-ti.atlassian.net.mcas.ms/browse/';

  /* =========================================================
     POOL VISIBILITY GROUPS (ADR-011)
     ---------------------------------------------------------
     A PRESENTATION FILTER, NOT ACCESS CONTROL. Every group's rows are
     embedded in this single generated file, so the hidden groups stay
     readable from devtools. The product owner chose that trade-off; ADR-011
     states the real fix.

      The 4 groups arrive as DATA from Python (meta.visibilityGroups, ADR-009
      discipline: the web layer hardcodes no group list). Every consumer of
     contract.timeline / contract.table / contract.kpis is routed through the
     active group below — see _applyGroup().
     ========================================================= */
  var GROUP_STORAGE_KEY = 'agileops-visibility-group';

  var _groups = [];        // validated groups, in the contract's declared order
  var _activeGroup = null; // the group currently on screen
  var _activeTickets = null; // ticket ids of the active group (Set-like object)

  /**
   * Validate meta.visibilityGroups into a usable list.
   * Malformed entries are dropped, never rendered: a bad entry must degrade to
   * "fewer groups", not to a broken dashboard. Returns [] when absent.
   */
  function _resolveGroups() {
    var declared = (DATA && DATA.meta) ? DATA.meta.visibilityGroups : null;
    if (!Array.isArray(declared)) return [];

    var seen = {};
    var groups = [];
    declared.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var id = typeof g.id === 'string' ? g.id.trim() : '';
      var label = typeof g.label === 'string' ? g.label.trim() : '';
      if (!id || !label || seen[id]) return;
      if (!Array.isArray(g.families) || g.families.length === 0) return;
      var families = g.families.filter(function (f) {
        return typeof f === 'string' && f.trim();
      }).map(function (f) { return f.trim(); });
      if (families.length === 0) return;

      seen[id] = true;
      groups.push({ id: id, label: label, families: families, raw: g });
    });
    return groups;
  }

  function _groupById(id) {
    for (var i = 0; i < _groups.length; i++) {
      if (_groups[i].id === id) return _groups[i];
    }
    return null;
  }

  /** Pool family → true when it belongs to the active group. */
  function _poolInActiveGroup(pool) {
    if (!_activeGroup) return true;
    return _activeGroup.families.indexOf(String(pool == null ? '' : pool)) !== -1;
  }

  /** ticket → true when the active group owns it. */
  function _ticketInActiveGroup(ticket) {
    if (!_activeTickets) return true;
    return !!_activeTickets[String(ticket == null ? '' : ticket)];
  }

  /**
   * Ticket set of the active group, as a plain object used as a hash.
   * A missing/invalid set yields null, which makes every ticket pass — the
   * degraded-but-visible path (see _applyGroupActions).
   */
  function _buildTicketSet(group) {
    var tickets = group && group.raw ? group.raw.tickets : null;
    if (!tickets || typeof tickets !== 'object') return null;
    var set = {};
    ['passesInWindow', 'lateStarts', 'ratificationsSoon', 'ratificationsExpired', 'inFlightNow', 'staleInFlight', 'earlyStart']
      .forEach(function (scope) {
        var list = tickets[scope];
        if (!Array.isArray(list)) return;
        list.forEach(function (t) { set[String(t)] = true; });
      });
    return set;
  }

  /** Filter one global action list down to the active group's tickets. */
  function _filterActionList(list) {
    if (!Array.isArray(list)) return [];
    if (!_activeTickets) return list;
    return list.filter(function (r) {
      return r && _ticketInActiveGroup(r.ticket);
    });
  }

  /**
   * Build the ONE view object the whole render pass reads from.
   *
   * Every consumer below takes its input from here, so no render function can
   * accidentally read the unfiltered contract:
   *   kpis     → the active group's KPIs (never the global aggregate)
   *   timeline → only the active group's pool groups
   *   table    → only the active group's rows
   *   actions  → window.ChangeOpsActions filtered by group ticket
   */
  function _groupView() {
    var kpis = DATA.kpis;
    var timeline = DATA.timeline;
    var table = DATA.table;

    if (_activeGroup) {
      var gk = _activeGroup.raw ? _activeGroup.raw.kpis : null;
      if (gk && typeof gk === 'object') kpis = gk;

      timeline = timeline.filter(function (group) {
        return _poolInActiveGroup(group.pool);
      });
      table = table.filter(function (row) {
        return _poolInActiveGroup(row.pool);
      });
    }

    var actions = {
      passesInWindow: ACTIONS && Array.isArray(ACTIONS.passesInWindow) ? ACTIONS.passesInWindow : [],
      inFlightNow: ACTIONS && Array.isArray(ACTIONS.inFlightNow) ? ACTIONS.inFlightNow : [],
      staleInFlight: ACTIONS && Array.isArray(ACTIONS.staleInFlight) ? ACTIONS.staleInFlight : [],
      earlyStart: ACTIONS && Array.isArray(ACTIONS.earlyStart) ? ACTIONS.earlyStart : [],
      lateStarts: ACTIONS && Array.isArray(ACTIONS.lateStarts) ? ACTIONS.lateStarts : [],
      ratificationsSoon: ACTIONS && Array.isArray(ACTIONS.ratificationsSoon) ? ACTIONS.ratificationsSoon : [],
      ratificationsExpired: ACTIONS && Array.isArray(ACTIONS.ratificationsExpired) ? ACTIONS.ratificationsExpired : [],
    };
    if (_activeGroup) {
      if (_activeTickets) {
        actions = {
          passesInWindow: _filterActionList(actions.passesInWindow),
          inFlightNow: _filterActionList(actions.inFlightNow),
          staleInFlight: _filterActionList(actions.staleInFlight),
          earlyStart: _filterActionList(actions.earlyStart),
          lateStarts: _filterActionList(actions.lateStarts),
          ratificationsSoon: _filterActionList(actions.ratificationsSoon),
          ratificationsExpired: _filterActionList(actions.ratificationsExpired),
        };
      } else {
        // Contract defect: the group carries no ticket scopes. Showing nothing
        // would hide real data, so degrade to the global payload and shout.
        console.error('[ChangeOps] meta.visibilityGroups[' + _activeGroup.id +
          '].tickets is missing or malformed — action drawers are NOT scoped ' +
          'to this group.');
      }
    }

    return {
      kpis: kpis,
      timeline: timeline,
      table: table,
      actions: actions,
      barCount: timeline.reduce(function (n, g) {
        return n + (Array.isArray(g.bars) ? g.bars.length : 0);
      }, 0),
    };
  }

  /* =========================================================
     KPI RENDER — v1.1 action model, scoped to the active group
     ========================================================= */
  function renderKPIs(kpis, view) {
    var set = function (id, val) {
      var el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    // The action payload is already filtered to the active group by
    // _groupView(), so this total can never count another pool's passes.
    // T5: the headline total is EN VUELO (en curso ahora), not in-window.
    set('kpi-total', view.actions.inFlightNow.length);
    set('kpi-colgados', view.actions.staleInFlight.length);
    set('kpi-adelantados', view.actions.earlyStart.length);
    set('kpi-atrasados', kpis.lateStarts);
    set('kpi-coordinados', kpis.ratificationsSoon);
    set('kpi-en-curso', kpis.ratificationsExpired);

    _applyKPILabels();
  }

  function _applyKPILabels() {
    var labels = {
      'total': 'Pases en curso',
      'colgados': 'Pases fuera de ventana',
      'adelantados': 'Pases adelantados',
      'atrasados': 'Pases atrasados',
      'coordinados': 'Ratificaciones por vencer',
      'en-curso': 'Ratificaciones vencidas',
    };
    var section = document.getElementById('kpi-section');
    if (!section) return;
    Object.keys(labels).forEach(function (key) {
      var card = section.querySelector('.kpi-card[data-kpi="' + key + '"]');
      if (card) {
        var lbl = card.querySelector('.kpi-card__label');
        if (lbl) lbl.textContent = labels[key];
      }
    });
    // Reorder cards to the v1.1 action-model order
    ['total', 'atrasados', 'colgados', 'adelantados', 'coordinados', 'en-curso'].forEach(function (key) {
      var card = section.querySelector('.kpi-card[data-kpi="' + key + '"]');
      if (card) section.appendChild(card);
    });
  }

  /* =========================================================
     KPI ACTIONS (v1.1)
     ========================================================= */
  /** Bound once per card; reads the CURRENT view at click time. */
  function wireKPIClicks() {
    document.querySelectorAll('.kpi-card').forEach(function (card) {
      card.style.cursor = 'pointer';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      var handler = function () {
        _onKPIClick(card.dataset.kpi, _currentView || _groupView());
      };
      card.addEventListener('click', handler);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handler();
        }
      });
    });
  }

  /** `view` is the active group's view from _groupView() — never global ACTIONS. */
  function _onKPIClick(key, view) {
    var A = view.actions;
    if (key === 'total') {
      openActionDrawer('Pases en curso', A.inFlightNow, 'inFlightNow');
    } else if (key === 'colgados') {
      openActionDrawer('Pases fuera de ventana', A.staleInFlight, 'staleInFlight');
    } else if (key === 'adelantados') {
      openActionDrawer('Pases adelantados', A.earlyStart, 'earlyStart');
    } else if (key === 'atrasados') {
      openActionDrawer('Pases atrasados', A.lateStarts, 'lateStarts');
    } else if (key === 'coordinados') {
      openActionDrawer('Ratificaciones por vencer', A.ratificationsSoon, 'ratificationsSoon');
    } else if (key === 'en-curso') {
      openActionDrawer('Ratificaciones vencidas', A.ratificationsExpired, 'ratificationsExpired');
    } else if (key === 'conflictos') {
      toggleConflictsSection();
    }
  }

  function _scrollAndHighlightTimeline() {
    var section = document.getElementById('timeline-section') || document.getElementById('timeline');
    if (section && section.scrollIntoView) {
      try { section.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (e) { section.scrollIntoView(); }
    }
    // querySelectorAll reads the CURRENT DOM, so this only ever flashes the
    // active group's bars.
    var bars = document.querySelectorAll('.timeline__bar');
    bars.forEach(function (b) { b.classList.add('timeline__bar--flash'); });
    if (_flashTimer) window.clearTimeout(_flashTimer);
    _flashTimer = window.setTimeout(function () {
      bars.forEach(function (b) { b.classList.remove('timeline__bar--flash'); });
      _flashTimer = null;
    }, 1000);
  }

  /* =========================================================
      CONFLICTS SECTION (feature conflict-visibility)
      ---------------------------------------------------------
      One row per Implementación-vs-Implementación overlap of the
      active group. The timeline owns the overlap math; here we only
      render rows, recenter the viewport on a pair (focusConflict)
      and flash its two bars. Touch-friendly: no hover dependence.
      ========================================================= */
  var _conflictsOpen = false;
  var _conflictListBound = false;
  var _conflictFlashTimer = null;

  function _renderConflictsSection() {
    var section = document.getElementById('conflicts-section');
    var listEl = document.getElementById('conflicts-list');
    var countEl = document.getElementById('conflicts-count');
    var kpiEl = document.getElementById('kpi-conflictos');
    if (!section || !listEl || !countEl || !kpiEl) return;

    var pairs = (window.Timeline && typeof window.Timeline.conflictList === 'function')
      ? window.Timeline.conflictList()
      : [];

    countEl.textContent = pairs.length;
    kpiEl.textContent = pairs.length;

    listEl.innerHTML = pairs.map(function (p) {
      return '<li class="conflicts-list__item">'
        + '<button type="button" class="conflicts-list__button" data-pair="' + p.i + '">'
        + '<strong>' + _esc(p.responsable) + '</strong>'
        + '<span class="conflicts-list__pair">' + _esc(p.ticketA) + ' × ' + _esc(p.ticketB) + '</span>'
        + '<span class="conflicts-list__hours">' + _esc(p.start) + '\u2013' + _esc(p.end) + '</span>'
        + '</button></li>';
    }).join('');

    section.hidden = pairs.length === 0 || !_conflictsOpen;
  }

  function toggleConflictsSection() {
    _conflictsOpen = !_conflictsOpen;
    var section = document.getElementById('conflicts-section');
    var countEl = document.getElementById('conflicts-count');
    var card = document.querySelector('.kpi-card[data-kpi="conflictos"]');
    if (card) card.classList.toggle('kpi-card--active', _conflictsOpen);
    if (!section || !countEl) return;

    var count = parseInt(countEl.textContent, 10) || 0;
    section.hidden = !_conflictsOpen || count === 0;
    if (!section.hidden && section.scrollIntoView) {
      try { section.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (e) { section.scrollIntoView(); }
    }
  }

  /** Click a row → recentre the 4h viewport on the overlap, refresh the group
   *  indicator (the bar count changed) and flash both bars of the pair. */
  function _onConflictRowClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-pair]') : null;
    if (!btn) return;
    var result = (window.Timeline && typeof window.Timeline.focusConflict === 'function')
      ? window.Timeline.focusConflict(parseInt(btn.dataset.pair, 10))
      : null;
    if (!result) return;

    var timelineSection = document.getElementById('timeline-section')
      || document.getElementById('timeline');
    if (timelineSection && timelineSection.scrollIntoView) {
      try { timelineSection.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (err) { timelineSection.scrollIntoView(); }
    }
    if (_currentView) _renderGroupIndicator(_currentView);

    var nodes = [];
    var na = document.querySelector('[data-idx="' + result.idxA + '"]');
    var nb = document.querySelector('[data-idx="' + result.idxB + '"]');
    if (na) nodes.push(na);
    if (nb) nodes.push(nb);
    if (!nodes.length) return;
    nodes.forEach(function (b) { b.classList.add('timeline__bar--flash'); });
    if (_conflictFlashTimer) window.clearTimeout(_conflictFlashTimer);
    _conflictFlashTimer = window.setTimeout(function () {
      nodes.forEach(function (b) { b.classList.remove('timeline__bar--flash'); });
      _conflictFlashTimer = null;
    }, 1200);
  }

  /** Delegation, bound once: the list is re-rendered per group. */
  function _wireConflictList() {
    if (_conflictListBound) return;
    var listEl = document.getElementById('conflicts-list');
    if (!listEl || typeof listEl.addEventListener !== 'function') return;
    listEl.addEventListener('click', _onConflictRowClick);
    _conflictListBound = true;
  }

  /* =========================================================
     ACTION DRAWER — reuses the existing right drawer (ADR-008)
     ========================================================= */
  function openActionDrawer(titleText, records, kind) {
    var drawer  = document.getElementById('drawer');
    var overlay = document.getElementById('drawer-overlay');
    var title   = document.getElementById('drawer-title');
    var body    = document.getElementById('drawer-body');
    if (!drawer) return;

    records = Array.isArray(records) ? records : [];
    title.textContent = titleText + ' (' + records.length + ')';
    body.innerHTML = records.length
      ? '<div class="action-list">'
        + records.map(function (r) { return _actionCard(r, kind); }).join('')
        + '</div>'
      : '<div class="action-empty">Sin registros</div>';

    // Drawer stays open; JIRA opens in a new tab (target=_blank).
    drawer.setAttribute('aria-hidden', 'false');
    overlay.classList.add('active');
  }

  function _actionCard(r, kind) {
    var rows = [['Nombre APP', _esc(r.app)]];

    if (kind === 'ratificationsSoon' || kind === 'ratificationsExpired') {
      rows.push(['FEC. HORA. INI. RATI', _esc(r.iniRati)]);
      rows.push(['FEC. HORA. FIN. RATI', _esc(r.finRati)]);
      if (kind === 'ratificationsExpired') {
        rows.push(['FEC. HORA. FIN. RATI. TOTAL', _esc(r.endRatiTotal)]);
      }
    } else {
      rows.push(['FEC. HORA. INI. IMPL', _esc(r.iniImpl)]);
      rows.push(['FEC. HORA. FIN. IMPL', _esc(r.finImpl)]);
    }
    rows.push(['Recurso asignado', _esc(r.resource)]);
    rows.push(['Estado actual', _esc(r.status)]);

    return '<article class="action-card">'
      + '<a class="action-card__ticket" href="' + _jiraUrl(r.ticket) + '"'
      + ' target="_blank" rel="noopener noreferrer"'
      + ' title="Abrir ' + _esc(r.ticket) + ' en JIRA">'
      + _esc(r.ticket)
      + '<span class="action-card__ext" aria-hidden="true">\u2197</span>'
      + '</a>'
      + '<dl class="action-card__fields">'
      + rows.map(function (pair) {
          return '<dt>' + pair[0] + '</dt><dd>' + (pair[1] || '\u2014') + '</dd>';
        }).join('')
      + '</dl>'
      + '</article>';
  }

  function _jiraUrl(ticket) {
    return JIRA_BASE + encodeURIComponent(String(ticket || '').trim());
  }

  function _esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* =========================================================
     v1.1 STYLES — injected here to keep the build self-contained
     ========================================================= */
  function _injectStyles() {
    if (document.getElementById('changeops-v11-styles')) return;
    var css = ''
      + '.timeline__bar--flash{outline:3px solid var(--color-warning);outline-offset:1px;'
      + 'animation:co-flash .5s ease 2;}'
      + '@keyframes co-flash{0%,100%{filter:brightness(1)}50%{filter:brightness(1.4)}}'
      + '.action-list{display:flex;flex-direction:column;gap:10px;}'
      + '.action-card{border:1px solid var(--border-color);border-radius:8px;padding:10px 12px;'
      + 'background:var(--bg-surface-alt);}'
      + '.action-card__ticket{display:inline-flex;align-items:center;gap:6px;font-weight:700;'
      + 'color:var(--color-success);text-decoration:none;cursor:pointer;}'
      + '.action-card__ticket:hover{text-decoration:underline;}'
      + '.action-card__ext{font-size:12px;}'
      + '.action-card__fields{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:8px 0 0;'
      + 'font-size:12px;}'
      + '.action-card__fields dt{color:var(--text-secondary);font-weight:600;}'
      + '.action-card__fields dd{margin:0;word-break:break-word;}'
      + '.action-empty{color:var(--text-muted);font-size:13px;padding:16px 0;}'
      + '.badge--neutral{background:var(--bg-hover);color:var(--text-secondary);}'
      + '.drawer__link{display:inline-flex;align-items:center;gap:6px;font-weight:700;'
      + 'color:var(--color-success);text-decoration:none;cursor:pointer;}'
      + '.drawer__link:hover{text-decoration:underline;}'
      + '.row-link{display:inline-flex;align-items:center;gap:4px;font-weight:600;'
      + 'color:var(--color-success);text-decoration:none;cursor:pointer;}'
      + '.row-link:hover{text-decoration:underline;}';
    var style = document.createElement('style');
    style.id = 'changeops-v11-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* =========================================================
     TABLE RENDER — Data Contract v1 format
     ========================================================= */
  function renderTable(rows, group) {
    // Rendering, filtering, sorting and the next-hour window live in OpsTable
    // (components/table/table.js); this only hands it the active group's rows.
    // Filters, sort and mode survive a group change.
    if (window.OpsTable) window.OpsTable.setRows(rows, DATA.meta, group);
  }

  /** Legend pool chips from the SAME catalog the bars and the table use. */
  function _renderLegendPools() {
    var el = document.getElementById('timeline-legend-pools');
    if (!el || !window.Timeline || !window.Timeline.poolCatalog) return;
    el.innerHTML = window.Timeline.poolCatalog().map(function (c) {
      return window.Timeline.poolChipHtml(c.label);
    }).join('');
  }
  /* =========================================================
     DRAWER — bar detail (v1.1.4: full fields + JIRA ticket)
     ========================================================= */
  var _tableIndex = {};

  /** Indexed from the ACTIVE GROUP's rows: the drawer must not enrich a bar
   *  with a row belonging to a hidden pool. Keyed by ticket + start so
   *  duplicate tickets (impl + derivado) never collapse into one row. */
  function _tableKey(ticket, inicio) {
    return String(ticket || '') + '|' + String(inicio || '');
  }

  function _buildTableIndex(table) {
    _tableIndex = {};
    if (!Array.isArray(table)) return;
    table.forEach(function (r) {
      if (r && r.ticket) _tableIndex[_tableKey(r.ticket, r.inicio_impl)] = r;
    });
  }

  function _lookupTicket(ticket, inicio) {
    return _tableIndex[_tableKey(ticket, inicio)]
      || _tableIndex[_tableKey(ticket, '')]
      || null;
  }

  function openDrawer(barData) {
    var drawer  = document.getElementById('drawer');
    var overlay = document.getElementById('drawer-overlay');
    var title   = document.getElementById('drawer-title');
    var body    = document.getElementById('drawer-body');

    if (!drawer || !barData) return;

    // Enrich from the operational table (pool / NOMBRE APP / Estado Actual).
    var idx = _lookupTicket(barData.ticket, barData.iniPlan) || {};
    var appName = barData.name || idx.name || '';
    var pool = barData.pool || idx.pool || '';          // pool family (meta.poolOrder)
    var estadoActual = idx.status || barData.status || '';
    var recurso = barData.responsable || '';            // RECURSO ASIGNADO (v1.1.5)

    var typeLabel = barData.type === 'implementacion' ? 'Implementación' : 'Derivado';
    // T15: real planned dates when the bar carries them (clipped geometry
    // must never pose as data); computed fallback for older saved files.
    var startTime = barData.iniPlan || _fmtDateHHMM(barData.start);
    var endTime = barData.finPlan || _fmtDateHHMM(barData.start + barData.duration);

    title.textContent = barData.ticket;
    body.innerHTML = '<dl class="drawer__detail">'
      + '<dt>Ticket</dt><dd>'
      +   '<a class="drawer__link" href="' + _jiraUrl(barData.ticket) + '"'
      +   ' target="_blank" rel="noopener noreferrer">'
      +   _esc(barData.ticket) + '<span class="action-card__ext" aria-hidden="true">\u2197</span></a></dd>'
      + '<dt>Nombre APP</dt><dd>' + (_esc(appName) || '\u2014') + '</dd>'
      + '<dt>Pool</dt><dd>'
      +   (pool ? '<span class="badge badge--' + _poolKey(pool) + '">' + _esc(pool) + '</span>' : '\u2014')
      +   '</dd>'
      + '<dt>Tipo</dt><dd>' + typeLabel + '</dd>'
      + '<dt>Estado Actual</dt><dd>' + _estadoBadge(estadoActual) + '</dd>'
      + '<dt>Recurso asignado</dt><dd>' + (_esc(recurso) || '\u2014') + '</dd>'
      + '<dt>Inicio</dt><dd>' + startTime + '</dd>'
      + '<dt>Fin</dt><dd>' + endTime + '</dd>'
      + '</dl>';

    // Conflict partners (feature conflict-visibility): the timeline owns the
    // overlap math; the drawer just prints it. A tap on a conflict bar explains
    // the pair without needing hover (touch has no title tooltips).
    var conflicts = (window.Timeline && typeof window.Timeline.conflictsFor === 'function')
      ? window.Timeline.conflictsFor(barData)
      : [];
    if (conflicts.length) {
      body.innerHTML += '<ul class="drawer__conflicts">'
        + conflicts.map(function (c) {
          return '<li><span aria-hidden="true">\u26a0</span> Solapa con <strong>'
            + _esc(c.ticket) + '</strong> (' + _esc(c.start) + '\u2013' + _esc(c.end) + ')</li>';
        }).join('')
        + '</ul>';
    }

    drawer.setAttribute('aria-hidden', 'false');
    overlay.classList.add('active');
  }

  function _estadoBadge(estado) {
    var e = String(estado || '').trim();
    var cls = e === 'Coordinado' ? 'badge--coordinado'
      : e === 'Pase en curso' ? 'badge--pase-en-curso'
      : e === 'Inicio atrasado' ? 'badge--inicio-atrasado'
      : 'badge--neutral';
    return '<span class="badge ' + cls + '">' + (_esc(e) || '\u2014') + '</span>';
  }

  function closeDrawer() {
    var drawer  = document.getElementById('drawer');
    var overlay = document.getElementById('drawer-overlay');
    if (drawer) drawer.setAttribute('aria-hidden', 'true');
    if (overlay) overlay.classList.remove('active');
  }

  function _statusBadge(status) {
    var cls = status === 'coordinado' ? 'badge--coordinado'
      : status === 'pase-en-curso' ? 'badge--pase-en-curso'
      : 'badge--inicio-atrasado';
    var label = status.replace(/-/g, ' ');
    return '<span class="badge ' + cls + '">' + label + '</span>';
  }

  /** ADR-004: Convert minutes from window start to HH:MM display. */
  function _minToHHMM(min) {
    // Parse windowStart from contract
    var startParts = DATA.meta.windowStart.split(':');
    var startHour = parseInt(startParts[0], 10);
    var startMin = parseInt(startParts[1], 10);

    var totalMin = startHour * 60 + startMin + min;
    var hours = Math.floor(totalMin / 60) % 24;
    var mins = totalMin % 60;
    return _pad(hours) + ':' + _pad(mins);
  }

  /**
   * v1.1.7: render minutes-from-window-start as "DD/MM HH:MM" (same format as
   * the table). The window start datetime = date(meta.updatedAt) + meta.windowStart.
   * Day-aware, so bars on other dates get the right calendar day.
   */
  function _fmtDateHHMM(min) {
    var ws = DATA.meta.windowStart.split(':');
    var abs = parseInt(ws[0], 10) * 60 + parseInt(ws[1], 10) + min;

    var dayOffset = Math.floor(abs / 1440);
    var mod = ((abs % 1440) + 1440) % 1440;

    var m = /(\d{4})-(\d{2})-(\d{2})/.exec(DATA.meta.updatedAt);
    var y = m ? parseInt(m[1], 10) : 2026;
    var mo = m ? parseInt(m[2], 10) : 1;
    var d = m ? parseInt(m[3], 10) : 1;
    var dt = new Date(y, mo - 1, d + dayOffset);

    var dd = String(dt.getDate()).padStart(2, '0');
    var mm = String(dt.getMonth() + 1).padStart(2, '0');
    var hh = String(Math.floor(mod / 60)).padStart(2, '0');
    var mi = String(mod % 60).padStart(2, '0');
    return dd + '/' + mm + ' ' + hh + ':' + mi;
  }

  /**
   * Pool name → CSS-safe token (badge class suffix).
   *
   * DELEGATED to window.Timeline.poolKey — the single source of the mapping
   * (ADR-009). This file must never re-derive the slug: `toLowerCase()` alone
   * yields "s&f" and "agileops oro", both invalid in a CSS class selector, so
   * a local copy would silently produce unstyled badges.
   *
   * window.Timeline is inlined before this script by renderer.py, but the
   * fallback keeps the render working if the load order ever changes.
   */
  function _poolKey(pool) {
    if (window.Timeline && typeof window.Timeline.poolKey === 'function') {
      return window.Timeline.poolKey(pool);
    }
    // Last-resort slug; never a hardcoded pool list.
    return String(pool == null ? '' : pool)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown';
  }

  function _pad(n) {
    return String(n).padStart(2, '0');
  }

  /* =========================================================
     GROUP SELECTOR UI (ADR-011)
     ---------------------------------------------------------
     The selector is populated from meta.visibilityGroups, so adding a group is
     a Python-only change. The chosen id is persisted per browser so a person on
     a shared machine selects their pool once.
     ========================================================= */
  function _selectOptions(select) {
    if (!select) return;
    select.innerHTML = '';

    // Global filter: the empty value means "no group", i.e. every pool at once.
    var all = document.createElement('option');
    all.value = '';
    all.textContent = 'Todos';
    select.appendChild(all);

    _groups.forEach(function (g) {
      var opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.label;
      select.appendChild(opt);
    });
  }

  /**
   * Resolve the group to show on load.
   *
   * Default is "Todos" (no group): the dashboard opens on the global view and
   * the filter is a choice, not a requirement. A stored id wins, but ONLY if it
   * still exists. A corrupt or stale value (a pool list that changed after the
   * page was generated) is cleaned up and falls back to "Todos".
   */
  function _initialGroup() {
    var stored = storageGet(GROUP_STORAGE_KEY);
    if (stored) {
      var found = _groupById(String(stored).trim());
      if (found) return found;
      // Stale id: clean it up so the next load does not re-check a dead value.
      storageSet(GROUP_STORAGE_KEY, '');
      console.warn('[ChangeOps] Stored pool group "' + stored +
        '" no longer exists — falling back to all pools.');
    }
    return null;
  }

  function _onGroupChange(id) {
    // "" is the "Todos" option: no group filter at all.
    if (!id) {
      _applyGroup(null, { persist: true });
      return;
    }
    var group = _groupById(id);
    if (!group) group = _groups[0] || null;
    _applyGroup(group, { persist: true });
  }

  function _initGroupSelector() {
    var select = document.getElementById('pool-group-select');
    var wrap = document.getElementById('pool-group');

    if (_groups.length === 0) {
      // No groups published: the dashboard renders everything, unchanged.
      if (wrap) wrap.hidden = true;
      return;
    }
    if (!select) return;

    _selectOptions(select);
    select.addEventListener('change', function () {
      _onGroupChange(select.value);
    });
    select.value = _activeGroup ? _activeGroup.id : '';
  }

  /** Active group + on-screen record counts, always visible. */
  function _renderGroupIndicator(view) {
    var badge = document.getElementById('pool-group-badge');
    var counts = document.getElementById('pool-group-counts');

    if (badge) {
      if (_activeGroup) {
        badge.textContent = _activeGroup.label;
        badge.className = 'pool-group__badge pool-group__badge--' + _groupKey(_activeGroup.id);
      } else {
        // No group: the global view. Reset the class so the badge never keeps
        // the previous group's colour.
        badge.textContent = 'Todos los pools';
        badge.className = 'pool-group__badge';
      }
    }
    if (counts) {
      // "En la vista" = what the timeline actually drew (the 4h viewport), not
      // every bar in the 8h contract window.
      var shown = _visibleBarCount(view);
      counts.textContent = shown + ' pase' + (shown !== 1 ? 's' : '')
        + ' en la vista · ' + view.table.length + ' fila' + (view.table.length !== 1 ? 's' : '')
        + ' en la tabla';
    }
  }

  /**
   * Bars the timeline actually drew. Falls back to the contract count when the
   * component has not rendered yet (never understates what is on screen).
   */
  function _visibleBarCount(view) {
    if (window.Timeline && typeof window.Timeline.visibleBarCount === 'function') {
      return window.Timeline.visibleBarCount();
    }
    return view.barCount;
  }

  /** group id → CSS-safe token. Same rule as Timeline.poolKey (ADR-009). */
  function _groupKey(id) {
    if (window.Timeline && typeof window.Timeline.poolKey === 'function') {
      return window.Timeline.poolKey(id);
    }
    return String(id == null ? '' : id).toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'unknown';
  }

  /* =========================================================
     RENDER — one full, clean pass for the active group
     ---------------------------------------------------------
     Called on init and on every group change. It re-inits the timeline with the
     filtered contract (Timeline.init resets ALL of its internal state, so no
     bar, row or lane from the previous group can survive), clears the drawer
     and the table index, and resets the timeline scroll/highlight state so it
     never points at a row from another pool.
     ========================================================= */
  var _currentView = null;
  var _flashTimer = null;

  function _applyGroup(group, opts) {
    opts = opts || {};
    _activeGroup = group;
    _activeTickets = _buildTicketSet(group);

    var view = _groupView();
    _currentView = view;

    // A pending flash timer from the previous group would fire against stale
    // nodes; drop it.
    if (_flashTimer) {
      window.clearTimeout(_flashTimer);
      _flashTimer = null;
    }
    if (_conflictFlashTimer) {
      window.clearTimeout(_conflictFlashTimer);
      _conflictFlashTimer = null;
    }
    document.querySelectorAll('.timeline__bar--flash').forEach(function (b) {
      b.classList.remove('timeline__bar--flash');
    });

    // Close any drawer opened under the previous group.
    closeDrawer();

    renderKPIs(view.kpis, view);

    // Timeline — re-init with the filtered contract so Timeline's internal
    // _allBars / _rowMetrics / lane list are rebuilt from scratch. meta.poolOrder
    // stays the FULL list on purpose (ADR-009): Timeline skips lanes with no
    // bars in the 4h viewport, so the group shows only its own rows while a
    // group with zero bars renders an empty state instead of a broken layout.
    var container = document.getElementById('timeline');
    window.Timeline.init(container, {
      meta: DATA.meta,
      kpis: view.kpis,
      timeline: view.timeline,
      table: view.table,
    }, openDrawer);

    // AFTER the timeline render: the indicator's bar count is
    // Timeline.visibleBarCount(), which the render above just recomputed.
    // Reading it before init would report the previous group's number.
    _renderGroupIndicator(view);

    _renderTimelineEmptyState(view);
    _resetTimelineScroll();

    // CONFLICTS (feature conflict-visibility): read AFTER Timeline.init so the
    // pairs belong to the active group's contract slice.
    _wireConflictList();
    _renderConflictsSection();

    renderTable(view.table, group);
    _buildTableIndex(view.table);

    if (opts.persist) {
      // "Todos" persists as an empty string, so the choice survives a reload.
      storageSet(GROUP_STORAGE_KEY, group ? group.id : '');
    }
  }

  /**
   * The 4h viewport the timeline draws, as "04:30 y 08:30 (ventana de 4 h)".
   * Read from Timeline so the empty state and the grid can never disagree.
   */
  function _viewWindowLabel() {
    if (!window.Timeline || typeof window.Timeline.viewWindow !== 'function') {
      return DATA.meta.windowStart + ' y ' + DATA.meta.windowEnd;
    }
    var w = window.Timeline.viewWindow();
    return window.Timeline.clockLabel(w.startMin) + ' y '
      + window.Timeline.clockLabel(w.endMin) + ' (ventana de 4 h)';
  }

  /**
   * Timeline zero-result state. Rendered as a sibling of the timeline layers so
   * it cannot be wiped by a Timeline render, and written as plain text so an
   * empty group never reads as an error (ADR-011).
   */
  function _renderTimelineEmptyState(view) {
    var empty = document.getElementById('timeline-empty');
    if (!empty) return;

    // The viewport is always shown: it is what makes "no bars" a fact about the
    // snapshot rather than a broken layout.
    var windowEl = document.getElementById('timeline-empty-window');
    if (windowEl) {
      windowEl.textContent = _viewWindowLabel();
    }

    // A group can carry bars in the 8h contract window yet none inside the 4h
    // viewport; the empty state must follow what is drawn, not the contract.
    if (_visibleBarCount(view) > 0) {
      empty.hidden = true;
      return;
    }

    var label = _activeGroup ? _activeGroup.label : 'todos los pools';
    var families = _activeGroup ? _activeGroup.families.join(', ') : 'todos';
    var familiesEl = document.getElementById('timeline-empty-families');
    if (familiesEl) familiesEl.textContent = families;
    var labelEl = document.getElementById('timeline-empty-group');
    if (labelEl) labelEl.textContent = label;
    empty.hidden = false;
  }

  function _resetTimelineScroll() {
    var el = document.getElementById('timeline');
    if (el) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
    }
  }

  /**
   * A12: reveal the role=alert banner with the first error. Error path only;
   * the happy path never touches it. Plain textContent (no HTML injection).
   */
  function _showLoadError(firstError) {
    var box = document.getElementById('load-error');
    if (!box) return;
    var detail = document.getElementById('load-error-detail');
    if (detail) detail.textContent = String(firstError);
    box.hidden = false;
  }

  /* =========================================================
     INIT
     ========================================================= */
  function init() {
    initTheme();
    _injectStyles();

    if (!DATA) {
      console.error('[ChangeOps] MockOperations not loaded');
      _showLoadError('MockOperations not loaded');
      return;
    }

    // Validate contract
    var errors = validateContract(DATA);
    if (errors.length > 0) {
      console.error('[ChangeOps] Invalid Data Contract:');
      errors.forEach(function (e) { console.error('  - ' + e); });
      _showLoadError(errors[0]);
      return;
    }

    console.log('[ChangeOps] Data Contract v1 validated ✓');

    // Sync indicator — reads meta only, never pool data: it stays global.
    updateSyncIndicator();

    // Resolve the visibility groups (ADR-011). No groups → render everything,
    // which is exactly the pre-ADR-011 behaviour.
    _groups = _resolveGroups();
    _activeGroup = _initialGroup();
    _initGroupSelector();

    var tableHead = document.getElementById('table-head');
    var tableBody = document.getElementById('table-body');
    if (window.OpsTable && tableHead && tableBody) {
      window.OpsTable.init({
        head: tableHead,
        body: tableBody,
        toolbar: document.getElementById('table-toolbar'),
        jiraUrl: _jiraUrl,
      });
    }
    _renderLegendPools();

    // KPIs + timeline + table, all through the one group render pass.
    _applyGroup(_activeGroup, { persist: false });
    wireKPIClicks();

    // Drawer close handlers
    var closeBtn = document.getElementById('drawer-close');
    var overlayEl = document.getElementById('drawer-overlay');
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (overlayEl) overlayEl.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrawer();
    });
  }

  // Run when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
