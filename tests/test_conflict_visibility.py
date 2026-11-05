"""Regression probes for conflict visibility (feature odd/tasks/conflict-visibility.md).

Deliver 1 (T1+T2): both bars of an Implementación-vs-Implementación conflict pair
carry a visible conflict marking from the FIRST render, conflicts are computed on
full geometry (a real overlap is a conflict even outside the 4h viewport), the
timeline exposes Timeline.conflictsFor for the drawer, and the drawer complains
about the partner. pytest suite; the DOM probes need Node and skip when absent.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


PROBE_TIMELINE = r"""
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(process.argv[2], 'utf8');
const V = {'--timeline-row-height':'32px','--timeline-gap':'2px','--timeline-header-height':'28px','--timeline-label-width':'220px'};
function E(){
  return {innerHTML:'',textContent:'',scrollLeft:0,scrollTop:0,dataset:{},
    appendChild(){},addEventListener(){},querySelector(){return null;},
    querySelectorAll(){return {forEach(){}};},classList:{add(){},remove(){}},
    get firstChild(){return null;}};
}
const els = {};
const doc = {
  createElement(){ const e=E(); Object.defineProperty(e,'textContent',{
    set(v){ this._v=String(v); this.innerHTML=this._v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); },
    get(){ return this._v||''; }}); return e; },
  getElementById(id){ return els[id]||(els[id]=E()); },
  querySelectorAll(){ return {forEach(){}}; },
  addEventListener(){}, documentElement:E(), head:E(), readyState:'complete'
};
const sb = {console, Math, JSON, Date, parseInt, isNaN, String, Object, Array, RegExp};
sb.window=sb; sb.document=doc;
sb.getComputedStyle=()=>({getPropertyValue:n=>V[n]||''});
vm.createContext(sb); vm.runInContext(code, sb);
const T = sb.window.Timeline;
const bar=(tk,st,du,resp,type)=>({ticket:tk,name:tk,type:type||'implementacion',status:'coordinado',start:st,duration:du,responsable:resp||'Ana'});
// windowStart 04:00, updatedAt 04:30 -> viewOffset 30, viewport = 04:30..08:30
const c={meta:{updatedAt:'2026-11-05T04:30:00',windowStart:'04:00',windowEnd:'12:00',poolOrder:['P']},
  timeline:[{pool:'P',bars:[
    bar('E1',0,60),            // impl 04:00-05:00   overlaps A1 (30-60)
    bar('A1',30,90),           // impl 04:30-06:00   in pairs (E1,A1) and (A1,A2)
    bar('A2',60,60),           // impl 05:00-06:00   overlaps A1 (60-120)
    bar('DR',30,30,'Ana','derivado'),  // overlaps both, NEVER a conflict party
    bar('B1',300,120),         // impl 09:00-11:00   conflicts with B2 (360-420)
    bar('B2',360,60),          // impl 10:00-11:00   overlap OUTSIDE the 4h viewport
    bar('C1',30,120,'Bob',)    // same hours as A1, DIFFERENT lane -> not a conflict
  ]}]};
T.init(doc.getElementById('timeline'), c, null);
const b=els['timeline-bars'].innerHTML;
const clsOf=(tk)=>{
  const m=new RegExp('class="timeline__bar[^"]*" style="[^"]*" data-ticket="'+tk+'"').exec(b);
  return m ? m[0] : 'ABSENT';
};
const flagged=(tk)=>/timeline__bar--conflict/.test(clsOf(tk));
const conflictsFor=(tk,st,du,type)=>{
  try { return T.conflictsFor({ticket:tk,type:type||'implementacion',start:st,duration:du||60}); }
  catch(e){ return ['THREW: '+e.message]; }
};
let out;
try {
  out = JSON.stringify({
    E1:flagged('E1'), A1:flagged('A1'), A2:flagged('A2'), DR:flagged('DR'), C1:flagged('C1'),
    indicators:(els['timeline-indicators']||{innerHTML:''}).innerHTML,
    conflictsA1:conflictsFor('A1',30,90),
    conflictsA2:conflictsFor('A2',60,60),
    conflictsB1:conflictsFor('B1',300,120),
    conflictsDR:conflictsFor('DR',30,30,'derivado'),
  });
} catch(e){ out = JSON.stringify({error:String(e && e.message || e)}); }
console.log(out);
"""


def _run_probe(script_text, path):
    probe = ROOT / "tests" / "_probe_conflict.js"
    probe.write_text(script_text, encoding="utf-8")
    out = subprocess.run(
        ["node", str(probe), str(ROOT / path)],
        capture_output=True, text=True, check=True,
    )
    probe.unlink()
    return json.loads(out.stdout)


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_conflict_marking_and_api(tmp_path):
    d = _run_probe(PROBE_TIMELINE, "web/components/timeline/timeline.js")
    # S3/S5: passive marking on BOTH bars of every real pair...
    assert d["E1"] is True and d["A1"] is True and d["A2"] is True
    # ...and never on derivados or bars of another responsable (S2)
    assert d["DR"] is False and d["C1"] is False
    # S4: a real overlap outside the 4h viewport is still a conflict for the API
    assert d["conflictsB1"] == [{"ticket": "B2", "start": "10:00", "end": "11:00"}]
    assert d["conflictsDR"] == []
    # the drawer reads the partner + the overlap window (S6/S8)
    assert d["conflictsA1"] == [
        {"ticket": "E1", "start": "04:30", "end": "05:00"},
        {"ticket": "A2", "start": "05:00", "end": "06:00"},
    ]
    assert d["conflictsA2"] == [{"ticket": "A1", "start": "05:00", "end": "06:00"}]
    # the last conflict triangle is gone (feature conflict-visibility): passive
    # outlines + the list + the drawer name the pair, the triangle only collided
    # with the ticket chip
    assert d["indicators"] == ""


def test_conflict_outline_css():
    """S5: the conflict class must carry a passive outline, not only z-index."""
    css = _read("web/components/timeline/timeline.css")
    m = re.search(r"\.timeline__bar--conflict\s*\{[^}]*\}", css, re.S)
    assert m and "outline:" in m.group(0)


def test_drawer_uses_conflicts_for_api():
    """S6/S8: the drawer asks the timeline for the pair; it must not re-derive
    overlaps, and it surfaces '<ticket> (HH:MM–HH:MM)' lines."""
    js = _read("web/dashboard.js")
    assert "Timeline.conflictsFor" in js
    assert "Solapa con" in js


PROBE_LIST = r"""
const fs = require('fs'), vm = require('vm');
const code = fs.readFileSync(process.argv[2], 'utf8');
const V = {'--timeline-row-height':'32px','--timeline-gap':'2px','--timeline-header-height':'28px','--timeline-label-width':'220px'};
function E(){
  return {innerHTML:'',textContent:'',scrollLeft:0,scrollTop:0,dataset:{},
    appendChild(){},addEventListener(){},querySelector(){return null;},
    querySelectorAll(){return {forEach(){}};},classList:{add(){},remove(){}},
    get firstChild(){return null;}};
}
const els = {};
const doc = {
  createElement(){ const e=E(); Object.defineProperty(e,'textContent',{
    set(v){ this._v=String(v); this.innerHTML=this._v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); },
    get(){ return this._v||''; }}); return e; },
  getElementById(id){ return els[id]||(els[id]=E()); },
  querySelectorAll(){ return {forEach(){}}; },
  addEventListener(){}, documentElement:E(), head:E(), readyState:'complete'
};
const sb = {console, Math, JSON, Date, parseInt, isNaN, String, Object, Array, RegExp};
sb.window=sb; sb.document=doc;
sb.getComputedStyle=()=>({getPropertyValue:n=>V[n]||''});
vm.createContext(sb); vm.runInContext(code, sb);
const T = sb.window.Timeline;
const bar=(tk,st,du)=>({ticket:tk,name:tk,type:'implementacion',status:'coordinado',start:st,duration:du,responsable:'Ana'});
// windowStart 04:00, updatedAt 04:30 -> viewOffset 30 (04:30..08:30); window 04:00..12:00
const c={meta:{updatedAt:'2026-11-05T04:30:00',windowStart:'04:00',windowEnd:'12:00',poolOrder:['P']},
  timeline:[{pool:'P',bars:[
    bar('E1',0,60), bar('A1',30,90), bar('A2',60,60),   // visible overlap pair x2
    bar('B1',300,120), bar('B2',360,60)                // overlap 360-420, OFF view
  ]}]};
T.init(doc.getElementById('timeline'), c, null);
let out;
try {
  const before = T.viewWindow().offsetMin;
  const focused = T.focusConflict(2);        // the off-viewport pair (mid 390)
  const after = T.viewWindow().offsetMin;
  const indicatorsAfterFocus = doc.getElementById('timeline-indicators').innerHTML;
  T.focusConflict(0);                        // clamp: mid 45 -> back to 0
  const clamped = T.viewWindow().offsetMin;
  out = JSON.stringify({
    list:T.conflictList(),
    focusedIdx:focused, before:before, after:after, indicatorsAfterFocus:indicatorsAfterFocus,
    clamped:clamped, invalidIsTolerant:(T.focusConflict(99) === null || T.focusConflict(99) === undefined),
  });
} catch(e){ out = JSON.stringify({error:String(e && e.message || e)}); }
console.log(out);
"""


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_conflict_list_and_focus(tmp_path):
    """S7: the list names the pair (responsable, both tickets, overlap clocks);
    focusConflict re-anchors the 4h viewport on a pair outside the current
    view, clamps inside the 8h window, and tolerates bad indices."""
    d = _run_probe(PROBE_LIST, "web/components/timeline/timeline.js")
    assert "error" not in d, d.get("error")
    list_ = d["list"]
    assert [(p["ticketA"], p["ticketB"]) for p in list_] == [
        ("E1", "A1"), ("A1", "A2"), ("B1", "B2")]
    assert all(p["responsable"] == "Ana" for p in list_)
    off_pair = list_[2]
    assert (off_pair["idxA"], off_pair["idxB"]) == (3, 4)
    assert (off_pair["start"], off_pair["end"]) == ("10:00", "11:00")
    # recenter: mid of the off-view pair (390) - half view (120) clamped to
    # window end (12:00 -> 480-240 = 240 max offset)
    assert d["focusedIdx"] == {"idxA": 3, "idxB": 4}
    assert d["after"] == 240
    assert d["indicatorsAfterFocus"] == ""
    assert d["clamped"] == 0
    assert d["invalidIsTolerant"] is True


def test_conflicts_section_and_kpi_card_wiring():
    """S7: template ships the conflicts section + its KPI card; dashboard.js
    fills the list from Timeline.conflictList, refocuses through focusConflict
    and flashes the pair bars — it must not re-derive overlap math."""
    tpl = _read("web/dashboard_template.html")
    assert 'id="conflicts-section"' in tpl
    assert 'id="conflicts-list"' in tpl
    assert 'data-kpi="conflictos"' in tpl
    js = _read("web/dashboard.js")
    assert "Timeline.conflictList" in js
    assert "Timeline.focusConflict" in js
    assert 'id="kpi-conflictos"' in tpl or "kpi-conflictos" in js


def test_triangle_removed_and_legend_updated():
    """The triangle indicator is removed; the legend now explains the passive
    outline instead of the orange triangle."""
    tpl = _read("web/dashboard_template.html")
    css = _read("web/components/timeline/timeline.css")
    js = _read("web/components/timeline/timeline.js")
    assert "timeline__conflict" not in css and "timeline__indicators" not in css
    assert "_renderConflicts" not in js and "timeline-indicators" not in js
    assert 'id="timeline-indicators"' not in tpl
    # legend: the triangle swatch is replaced by an outline swatch
    assert "timeline-legend__conflict" not in tpl
    assert "timeline-legend__swatch--conflict" in tpl
    assert "mismo recurso" in tpl
