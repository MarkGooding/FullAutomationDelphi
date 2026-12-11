# Full Automation Delphi

What do clinicians want from full automation of radiotherapy planning?

A static web page (GitHub Pages) for a Delphi study. This repository started as a
copy of a previous Delphi study app; that study's content has been removed.

## Phase 1

0. **Introduction**: who is running the study, who is invited, and the steps of this round.
1. **Background** to the project.
2. **The Delphi process**: how the study will run.
3. **Register**: name, email, profession, years of experience, country, consent. Participants see what they are signing up to before registering.
4. **One open question**: what would you want to see from a Full Automation challenge?

Answers are kept in the participant's browser as they go and inserted into Supabase
when they register and when they submit.

## Editing the text

All participant-facing text is in `index.html`; editable sections are marked with an
`<!-- EDIT ME -->` comment. To flag new placeholder text on the page, wrap a label in
`<span class="draft-flag">Draft text</span>` and set `SHOW_DRAFT_FLAGS: true` in `app.js`.

If you change the question wording after the study opens, bump `INSTRUMENT_VERSION` in `app.js`.

## Setting up the database

1. Create a Supabase project for this study.
2. Run `supabase/schema.sql` in the SQL Editor.
3. Put the project URL and publishable (anon) key into `CONFIG` at the top of `app.js`.

The view `full_automation_phase1_latest` gives the latest answer per participant;
`full_automation_participants` lists everyone who registered.

### Keeping the free-tier project awake

Free Supabase projects pause after 7 days without activity. The workflow
`.github/workflows/supabase-keep-alive.yml` calls the `keep_alive()` database function
every Monday and Thursday (and on demand from the Actions tab). To set it up:

1. Run `supabase/keep_alive.sql` in the SQL Editor (it is also at the end of `schema.sql`).
2. Add two repository secrets (Settings > Secrets and variables > Actions):
   `SUPABASE_URL` (e.g. `https://<ref>.supabase.co`) and `SUPABASE_ANON_KEY` (the publishable key).

GitHub turns off scheduled workflows after 60 days with no repository activity; re-enable it
from the Actions tab if that happens.

## Running locally

```
python3 -m http.server 8000
```

then open http://localhost:8000.
