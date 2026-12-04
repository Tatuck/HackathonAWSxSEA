# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, equally important:

- **Students** from the 7 SEA universities in Madrid (UC3M, UPM, ICADE, UCJC, UCM, UEM, CUNEF). They browse open events from any club, often on a phone, and sign up in seconds with name, email, university and channels (email, WhatsApp).
- **Club organisers.** They publish events, check sign-ups by university with their organiser code, and send notices (general info, important change, reminder) to the people who signed up.

## Product Purpose

SEA Avisos puts every SEA club's events in one place and makes sure a change (a new room, a new time, a reminder) reaches the people who signed up, and only them. Success means a student never misses a change to an event they signed up for, and an organiser can tell everyone in one action.

## Positioning

"No sustituimos WhatsApp, lo organizamos." SEA knows who signed up for which event across every club and university. It notifies only those people, by email (with an .ics calendar file) and with a message ready to forward to the event's WhatsApp group.

## Operating Context

- Students reach an event from a shared link or the public board (`frontend/index.html`, `frontend/event.html`), usually on a phone.
- Organisers work from the panel (`frontend/admin.html`), protected by a per-event organiser code (`demo` on the sample events).
- Notices go out through AWS SES. The WhatsApp text is copied or opened with wa.me into the event's group. Optionally, Bedrock drafts the notice from a short note.
- The project is a hackathon entry (AWS x SEA, module 6) and will be demoed live to the jury.

## Capabilities and Constraints

- Contract fixed in `PLAN.md` section 3: university ids and colours, data model, API routes, front-end module names.
- Front end: HTML + vanilla JS + CSS with no frameworks or build step, served as a static site from S3. It runs against a mock (`frontend/js/mock.js`) until the API is live.
- Back end: Python 3.12 on Lambda (Function URL), DynamoDB, SES and optionally Bedrock, in `eu-west-1`.
- Several people and agents edit the repo at once. File ownership is set in `PLAN.md` section 4.
- Undecided: whether the SEA orange (#FF9900) and ink (#161D26) are binding for the web UI. The user did not confirm them as a constraint; they are only required in the notification emails (`PLAN.md`, A3).

## Brand Commitments

- Name: SEA Avisos. Spanish copy throughout.
- Hackathon identity, set by the user: the typography and grid of the hackathon site (https://db1470yzxtmai.cloudfront.net/reto.html) are binding. That means Noto Sans Mono headings at weight 400, Noto Sans text, an 80 px graph-paper cell grid, blocks sized in whole cells with a hairline outline, and ink, orange (#FF9900) and red (#FF462E) blocks.
- Each university's colour (`PLAN.md` 3.1, `frontend/js/universities.js`) identifies that university in chips and charts.

## Evidence on Hand

- Sample events and sign-ups in `frontend/js/mock.js` and `infra/seed.sh`. They are demo data, not real usage.
- No real testimonials, usage numbers or partner logos. Do not invent any.

## Product Principles

1. Only the people who signed up get notified: relevance over reach.
2. Work with WhatsApp, not against it: every notice ends in something ready for the group.
3. Signing up takes seconds on a phone.
4. One action for the organiser to tell everyone.
5. It must hold up when demoed live: readable when projected and on a phone, with no broken states.
