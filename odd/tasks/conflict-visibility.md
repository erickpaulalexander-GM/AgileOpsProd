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
- S4 (tech, revised 2026-11-05 by L8): pairs are computed on FULL geometry (start..start+duration), not clipped-to-viewport geometry, as the single source of truth. The triangular conflict indicator is REMOVED: the pair is signalled by the passive outline on both bars, the conflict list and the drawer (the triangle drew over the ticket chip and added no information the list did not carry).
- S10 (user, L8): the timeline legend must explain the new signal (outline) instead of the removed triangle.
- S5 (tech): Marking uses `outline` (not `border`) so geometry and the derivado dashed border stay intact (flash-onfocus pattern already uses outline).
- S6 (tech): Drawer enrichment through a timeline public API (`Timeline.conflictsFor`) — drawer must not re-implement overlap math; clock labels derive from windowStart + minutes.
- S7 (tech): List items must bring the pair's both bars into view: viewport focus (recenter `_viewOffsetMin` on the overlap) + flash on both bars for desktop parity too.
- S8 (tech): The drawer must show conflict info in Spanish consistent with the rest of the UI: e.g. `⚠ Solapa con <ticket> (<HH:MM>–<HH:MM>)`; several pairs → one line each.
- S9 (test): Every rule gets a Node-probe regression test following `tests/test_timeline_global_view.py` patterns; RED observed before implementation of each unit.

## Tasks

- T1 (S2,S4,S5,S9) route: inline — expose conflict pairs once per contract (full geometry), keep triangle behavior, add `.timeline__bar--conflict` outline marking both bars. ✅ commit: db9766d (probe test covering marking, API, triangle count).
- T2 (S6,S8,S9) route: inline — `Timeline.conflictsFor` + drawer lines. ✅ commit: db9766d (source test for the drawer call + `Solapa con`).
- T3 (S7) route: inline — KPI card count + conflict list section + focus/flash from list. ✅ commit: 3878ce7 (probe: conflictList ordering/fields, focus recenter 240, clamp, invalid index tolerant; wiring test for template+dashboard).
- T4 route: inline — docs: `web/components/timeline/timeline.md` updated. ✅ commit: 3878ce7 (semantics + new APIs).
- T5 (S4,S10) route: inline — remove the triangle indicator (JS render layer, CSS layer + triangle styles, template layer div) and update the legend to the outline swatch. ✅ commit: deliver-3 (probes updated: indicators stay empty; legend/CSS/JS source probes).

## Verification

- `python -m pytest tests/ -q` → 226 passed (66 with conflict-visibility probes; Node v24.19.0) — 225 en la entrega + 1 tras el fix de lint `6a91e56`.
- `python -m ruff check .` → `All checks passed!` (el E401 de `tests/test_table_pipeline.py` ya estaba en `origin/main`; autofix en `6a91e56`).
- `python run.py` regenerated `workspace/output/dashboard.html` with the new wiring inline (visual smoke by user's trial run pending).
- Record the route per task: all inline (Write trigger (a/b) never fired: disjoint small units, parent context nominal).
- RDD assess (`--base-ref origin/main --committed-only`): `risk=medium`, `review_due=false` (`under_budget`) → sin review; boundary pendiente hasta un commit high-risk o petición explícita.

## Log

- L1 (2026-11-05, user, verbatim): "evalua otras alternativas para el tema de los conflictos, la q permita una mejor visivilidad y entendimiento" → evaluated 5 alternatives (A border, B tooltip, C badge, D list, E interactive triangle) with tradeoffs.
- L2 (2026-11-05, user, verbatim): "en horario de oficina se usa en desktop pero en las madrugadas lo consultamos desde el celular" → tosses hover/tooltip-only options; combo chosen: list (D)+drawer (B)+passive border (A). Staged: deliver-1 = A+B, deliver-2 = D. User: "ok, probemos si no hacemos rollback".
- L3 (2026-11-05 analysis): Root semantics of today's confusion — triangle is per-PAIR placed at the visible-overlap midpoint, row-centered; `_hasConflict` only boosts z-index (`timeline.css:387`). Verified against `workspace/output/dashboard_data.json` (2026-11-05 10:40 run): OCD-245579 impl 10:30–12:00 × MVPLEGBCP-253149 impl 11:00–12:00 (Ruben, ORO vs PROD pools double-booked); 253149's derivado pass 10:00–11:00 excluded from conflicts.
- L4 (2026-11-05): RED phase exposed a latent bug — the conflict class was computed after the bars HTML, so `.timeline__bar--conflict` never appeared on first paint; fixed by sourcing flags from the contract-time pair index.
- L5 (2026-11-05): Probe fixture bug caught by its own assertion: initial B1/B2 bars were back-to-back (overlap empty); assertions must be derived from the geometry, not from intent.
- L6 (2026-11-05): focusConflict clamp derived: offset = clamp(midpair − 120, 0, windowMinutes − 240). With window 10:00–18:00 the off-view pair recentres to 13:30; triangles re-render under the active viewport only.
- L7 (2026-11-05, delivery): both work-unit commits kept independent (db9766d marking+drawer; 3878ce7 list+focus) so a rollback only needs `git revert 3878ce7` (list) or both (full feature). KPI card value and count live on `kpi-conflictos` / `conflicts-count`.
- L8 (2026-11-05, user, verbatim): "el triangulo naranja ya no seria necesario entonces?" → answered YES (redundant after outline+list+drawer; it only collided with the ticket chip). User (verbatim): "si y hay q editar donde sale la leyenda del timeline". → deliver-3: triangle layer removed (JS/CSS/template), legend switched to `timeline-legend__swatch--conflict` ("Contorno naranja en ambas barras: mismo recurso, solape de implementación").
- L9 (2026-12-01, user, verbatim): "verifica que esta versión este lista para clonar . push" (contexto: la copia del cliente estaba desfasada). Evidencia: `pytest` 226 passed, `ruff check .` limpio tras `6a91e56` (E401 preexistente en `origin/main`, autofix), RDD assess medium/`under_budget`. Push de `feat/conflict-visibility` a `origin`; ante la pregunta de entrega el usuario eligió **"Merge a main y push"** → fast-forward `main` `036d7aa`→`6a91e56` y push de `main` (el cliente lo recibe con `git pull`).
- L10 (2026-12-01, review): el usuario pidió que la entrega pasara por review nativo. Candidatura `036d7aa..d291ecf` (9 archivos / 832 líneas, lentes `review-readability`+`review-reliability`, presupuesto de corrección 200): `review start` OK con línea `review-e014997f3201fdd1`, pero la STATUS post-START devolvió `gentle-ai.review-integration.failure/v2` → `operation_timeout` / `context deadline exceeded` / `retry_safe=false`. Handoff de defecto de proveedor (`_shared/provider-defect-report.md`): el usuario eligió **"Continuar sin reportar"** → invocación de declinación capturada ejecutada exactamente una vez (`action=declined`, `consent=declined_this_candidate`, target idéntico) y STATUS nativa limpia (`candidates=[]`). **Sin receipt de review**; ante el reintento el usuario eligió **"Dejarlo sin review"** → la entrega queda bajo política ordinaria del repo (medium / `under_budget`).
