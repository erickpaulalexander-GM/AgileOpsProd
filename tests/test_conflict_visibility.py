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
const ind=els['timeline-indicators'].innerHTML;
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
    triangles:(ind.match(/timeline__conflict/g)||[]).length,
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
    # triangle placement unchanged: one per pair whose overlap is inside the viewport
    assert d["triangles"] == 2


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
