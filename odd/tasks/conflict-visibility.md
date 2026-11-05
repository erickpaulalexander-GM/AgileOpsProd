# Conflict visibility in the timeline+risk conflict indicator

**Objective**: Make timeline conflicts (Implementación vs Implementación) understandable: which bars are in a conflict pair, who they overlap with and when — working on desktop AND touch (phone at dawn).
**Branch**: `feat/conflict-visibility` (from `main` @ 036d7aa)
**Delivery strategy**: `ask-on-risk` — 2 work-unit commits: T1+T2 (marking + drawer), then T3 (list + focus/flash). User accepted a rollback-friendly staged attempt.
**Test runner**: `python -m pytest tests/ -x -q` (Node probes need node — v24.19.0 installed).

## Specs

Quote-verbatim user language; the rest is derived acceptance from this same chat log.

- S1 (user): "ok, probemos si no hacemos rollback" — authorize the staged implementation of conflict-visibility improvements 1+2+3 as proposed: (2) drawer shows the pair, (3) visible marking of both bars of the pair, (1) conflict list + KPI with tap/click → focus + flash.
- S2 (chat decision): The conflict pairing keeps its meaning: only `implementacion` × `implementacion` bars of the same responsable form a conflict pair (deridados excluded, as `_detectConflicts` does today).
- S3 (chat decision): Marking must be passive (visible without interaction) and must NOT rely on hover/title for understanding (touch has no title tooltips).
- S4 (tech): Computing pairs on FULL geometry (start..start+duration), not clipped-to-viewport geometry; triangle placement keeps today's viewport-clip behavior but must source pairs from the same single computation (one source of truth).
- S5 (tech): Marking uses `outline` (not `border`) so geometry and the derivado dashed border stay intact (flash-onfocus pattern already uses outline).
- S6 (tech): Drawer enrichment through a timeline public API (`Timeline.conflictsFor`) — drawer must not re-implement overlap math; clock labels derive from windowStart + minutes.
- S7 (tech): List items must bring the pair's both bars into view: viewport focus (recenter `_viewOffsetMin` on the overlap) + flash on both bars for desktop parity too.
- S8 (tech): The drawer must show conflict info in Spanish consistent with the rest of the UI: e.g. `⚠ Solapa con <ticket> (<HH:MM>–<HH:MM>)`; several pairs → one line each.
- S9 (test): Every rule gets a Node-probe regression test following `tests/test_timeline_global_view.py` patterns; RED observed before implementation of each unit.

## Tasks

- T1 (S2,S4,S5,S9) route: inline — expose conflict pairs once per contract (full geometry), keep triangle behavior, add `.timeline__bar--conflict` outline marking both bars. ✅ commit: db9766d (probe test covering marking, API, triangle count).
- T2 (S6,S8,S9) route: inline — `Timeline.conflictsFor` + drawer lines. ✅ commit: db9766d (source test for the drawer call + `Solapa con`).
- T3 (S7) route: inline — KPI card count + conflict list section + focus/flash from list. Commit: deliver-2. PENDING.
- T4 route: inline — docs: `web/components/timeline/timeline.md` updated for the new affordances. PENDING (folded into deliver-2).

## Log

- L1 (2026-11-05, user, verbatim): "evalua otras alternativas para el tema de los conflictos, la q permita una mejor visivilidad y entendimiento" → evaluated 5 alternatives (A border, B tooltip, C badge, D list, E interactive triangle) with tradeoffs.
- L2 (2026-11-05, user, verbatim): "en horario de oficina se usa en desktop pero en las madrugadas lo consultamos desde el celular" → tosses hover/tooltip-only options; combo chosen: list (D)+drawer (B)+passive border (A). Staged: deliver-1 = A+B, deliver-2 = D. User: "ok, probemos si no hacemos rollback".
- L3 (2026-11-05 analysis): Root semantics of today's confusion — triangle is per-PAIR placed at the visible-overlap midpoint, row-centered; `_hasConflict` only boosts z-index (`timeline.css:387`). Verified against `workspace/output/dashboard_data.json` (2026-11-05 10:40 run): OCD-245579 impl 10:30–12:00 × MVPLEGBCP-253149 impl 11:00–12:00 (Ruben, ORO vs PROD pools double-booked); 253149's derivado pass 10:00–11:00 excluded from conflicts.
