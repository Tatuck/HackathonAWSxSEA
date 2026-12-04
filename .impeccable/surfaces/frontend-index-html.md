---
version: 1
slug: "frontend-index-html"
primary_target: "frontend/index.html"
related_targets: ["frontend/event.html","frontend/admin.html"]
---

# Surface: SEA Avisos web (tablón, evento, panel)

Scope: frontend/index.html (Persuade: tablón público), frontend/event.html (Operate: detalle e inscripción), frontend/admin.html (Operate: panel de organizadores). One world across the three.

Audience and job: students of 7 SEA universities find an event and sign up in seconds, often on a phone; organisers publish events, check sign-ups and send notices. Demoed live to the hackathon jury.

Constraints pinned by the user: typography and grid of the hackathon site (db1470yzxtmai.cloudfront.net/reto.html): Noto Sans Mono for headings at weight 400, Noto Sans for text, 80 px graph-paper cell grid, blocks sized in whole cells with a hairline outline, ink blocks and orange blocks. Contract ids in the HTML stay; JS behaviour stays.

## Direction contract

THESIS: Every event is a scoreboard. Date, time, countdown and sign-ups are lit seven-segment digits in fixed cells of the reto grid, so the board reads like a station clock, not a card feed. Refuses the category's grid of same-size event cards with a cover image.

OWN-WORLD: White graph paper with #DEDEE3 80 px cells; content blocks snap to whole cells with a 1 px ink outline. Scoreboard blocks are ink #161D26 with SEA orange #FF9900 segments and unlit segments kept as ghost cells (#26303C). Change and alerts use #FF462E. University colours appear only as small square swatches and the stacked attendance row. Headings in Noto Sans Mono 400, body in Noto Sans, segments for numbers only. Square corners throughout.

STORY: A visitor sees the next event lit on a scoreboard, understands that SEA sends only that event's changes by email and WhatsApp, and signs up. An organiser loads an event, sees the counters, sees the notice before it sends, and sends it.

FIRST VIEWPORT: Home at 1440: nav bar one cell high; left 7 cells: Noto Sans Mono headline and one paragraph; right 8×5 cells: ink scoreboard with the next event's title, DD·MM HH:MM in orange segments, countdown and sign-ups, then an orange cell "Inscribirme" (primary action, links to that event) beside a red cell showing that event's latest change. One cell row below: the 7 universities as filter cells.

FORM: Seven-segment display family (catalog signals-instruments-seven-segment-alarm-clock), the dealt lead of the bolder re-roll; raised with: a NEW-style stamp on changed events (cereal aisle), a full trace row per notice (jacquard), a countdown in days (pickling). seed:20219312559f61fd

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
