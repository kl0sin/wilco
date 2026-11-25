# Organisation settings: notes

Prototype: `index.html` (both variants, a Variant switch, View as Owner/Admin/Member, “Pretend it is” for the clock, light and dark theme in the sidebar). Screenshots in `shots/`; the script `shoot.mjs` takes the screenshots and runs the check (Playwright, browser clock 2026-11-25 07:00 UTC, which is 8:00 in Warsaw, browser time zone Europe/Warsaw).

## Recommendation: B, faithful to the code

B, because consistency between views is a hard rule, the address `/settings/fields` already sits under `/settings`, and further organisation settings have somewhere to go. To say it plainly: the variants differ only in how you move around the page (one long page or sections with links). The form, the time zone picker, the “Before you save” text and the save bar are the same in both.

B is now built like the project settings in the code, not like the earlier version of the prototype:
- section links like `app-settings-nav`: a `<nav>` with links (each section has its own address, here `#general`, `#fields`, `#signin`), `aria-current="page"`, no icons, no ARIA tabs roles and no arrow keys;
- `app-split`: a 380 px panel, a gap of 32 (measured in the script);
- the side panel is a plain heading and paragraph (“What settings change”), as in the project, shown on every section; the card with the big clock is gone;
- every section has a visible h2;
- the sentence for Admin and Member (“Only an Owner can change the name and time zone.”) stands in the lead of the page header, like `readOnlyLead` in the project, so both columns start on the same line;
- the Custom fields section is the content of today's page: an h2 with Create field as the section's action, a lead, rows (name, type 120 px, chips with the option colours, More with an Edit / Retire… menu), Retired fields as a disclosure list with Restore.

The costs of B, named honestly: Custom fields is one click further away. The sidebar does not get shorter than today: Owner and Admin still have four items in Workspace (Custom fields goes out, Organisation comes in), and Member gains a fourth, a read-only page with two things on it.

## What I changed after the review

- Clock: by default Tuesday 24 November, 22:00 UTC (the “Pretend it is” switch, also 07:00 UTC on Wednesday and the real time). The “Ends at once” case in Tokyo shows at any time of opening; the script checks it with the browser clock at 07:00 UTC.
- Combobox: keyboard focus selects the value and does not open the list; the list opens on a click, on typing, on arrow down or up and on Alt+arrow. A second click (also on the chevron) closes it. Typing after a click starts a new search rather than adding to the name.
- Highlight: the text is also highlighted in a long zone name (“Vladivostok Standard Time”, “Tokelau Time”) and in the old name (“formerly Calcutta” for “calc”).
- Under the field: with an unsaved change the hint says “Saved: UTC.” instead of “Not chosen yet…”.
- Below 560 px the line with the offset and the time under the field really shows (a wrong selector and rule order).
- Sentence: “Days will end at midnight in Tokyo, 9 hours before midnight in UTC.” The reference zone is always the saved zone.
- Save bar when saving ends a sprint: “Saving ends Dispatch, Sprint 14” and the button “Save and end sprint”. After saving the bar says what happened: “Dispatch, Sprint 14 closes the next time anyone opens Dispatch.” A closed sprint does not come back to the list after going back to UTC.
- In A, read-only, both lists have their values in one column.
- The page carries a prototype note (in the colour of the prototype bar, not the product's) listing what needs a new API.
- The prototype bar at 390 px is one line with a “Controls” button.
- “Ask Anna K.” removed: it would need showing a Member who the Owner is, and it does not handle several Owners. The project does not do it either.

Where the review was wrong or I did not follow it:
- “The notes mark only the Sign-in endpoint”: the previous notes.md already had GET/PATCH of the organisation and the reading of sprints. The mark on the page itself was missing; added.
- “One 28 px indent in every card”: the code has different indents, the form and the `dl` list 28, the Custom fields rows 16/24 (`org-fields-page.css`). I took the values from the code, because the point is faithfulness to the code.
- The focus ring on text fields stays as in the app (the global `:focus-visible` from `base.css`). Had I changed it only here, the organisation settings would differ from the project settings. The mismatch with his decision (“caret only”) is a question for the owner.

## What the code has today

- Table `organisation`: `id`, `name`, `settings` (jsonb), `created_at`. One organisation per installation.
- The zone is `settings.timeZone`. Only `orgZone` in `sprint-settle.ts` reads it; nothing writes it, and whoever starts to must validate it. “Today” depends on the zone: the start and end of a sprint, closing on read (`settleSprints`: unfinished work to the next sprint or the backlog, sets `ended_at`, so changing the zone back does not reopen a sprint), days in status, the Resolved since filter.
- Permissions (`ability.ts`): only Owner has `updateSettings` on `Organisation`; Admin has `read` and `defineFields`; Member `read`.
- The organisation's name is not shown anywhere nor returned by the API. The sign-in page does not show the name.
- Sign-in and the address are the server's environment variables, not the database.

## What each variant needs from the API

Both variants need the same:
1. Reading the organisation: `GET /api/v1/organisation` → `{ name, timeZone: string | null, today, version }` for every role. Today there is no endpoint, and `/me` does not return the name.
2. Saving: `PATCH /api/v1/organisation` → `{ name?, timeZone?, version }`, Owner only. A name of 1 to 100 characters. The zone checked with Intl and `pg_timezone_names` (an unknown zone silently gives UTC today). A version against overwriting, an entry in the audit log.
3. Reading the running sprints of all projects: project, name, last day, number of unfinished issues, next sprint. The browser works out “ends in” and “at once”.
4. Reading the sign-in settings from the configuration (Owner and Admin, no secrets).
5. The name on the sign-in page: a public read of the name and a change to that page. Without it the Name field has no visible effect today.
6. Front end only: `app-save-bar` must take its own label, button and after-save text.

B needs no further API: Custom fields uses today's field endpoints; only the route changes (`/settings/fields` as a section of the `/settings` page).

## Permissions

| | Owner | Admin | Member |
|---|---|---|---|
| Sees the page | yes | yes | yes |
| Changes the name and zone | yes | no (code) | no |
| Custom fields (B: a section) | yes | yes | no |
| Sign-in, read-only | yes | yes | no (to decide) |

## Questions for the owner

1. Text fields: today the app draws a global 2 px ring on them, and his decision says “focus is the caret alone in the accent colour”. Change that across the app (and so here too), or keep the ring? On an error the ring surrounds the red edge.
2. Should Admin be able to change the name and zone? The code says Owner only.
3. B moves Custom fields from the sidebar into a section of the organisation settings. Agreed, knowing that the sidebar does not get shorter and Member gains an item?
4. Should Member see the organisation page at all (two read-only things), or is nothing enough?
5. A save that closes a sprint: is naming the effect in the bar (“Save and end sprint”) enough, or does he want an extra confirmation?
6. Where should the organisation's name show: the sign-in page, the brand row in the sidebar, anything else? Today nowhere.
7. Should Member see Sign-in? In the prototype they do not.

## Prototype simplifications

- Saving is faked (a delay, no server and no version conflict). Sprints and fields are invented; sprint dates are counted from today in UTC by the prototype's clock.
- Custom fields: the field form, the Retire dialog and Restore are not rebuilt; the buttons only say that today's component opens. The empty, loading and error states are not either (unchanged from today's page).
- No warning about unsaved changes on leaving (the app has `unsaved.ts`).
- The zone list comes from the browser; the server checks the zone anyway.
