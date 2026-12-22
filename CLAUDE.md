# twoforfive-site

@.claude/fragments/workflow-transitions.md
@.claude/fragments/worktree-requirements.md
@.claude/fragments/app-repo-contract.md

## App

<!-- Every field is required. The /af-* commands stop if one is missing. -->

- **Stack:** Static website for twoforfive.app: the marketing page for the iPhone game Two for Five, with one playable night. Hand-written HTML, CSS and JavaScript modules on one canvas; no framework, no build step, no runtime dependencies.
- **Build:** `none` (the repo root is served as-is)
- **Test:** `npm test`
- **Lint:** `npx --yes prettier@3 --check . && npx --yes html-validate@9 "*.html"`
- **Setup:** `none` (preview locally with `python3 -m http.server 8000`)
- **Bundle id:** n/a (website; domain `twoforfive.app`)
- **GitHub:** `comike011/twoforfive-site`

## Conventions

- The approved design is `docs/superpowers/specs/2026-12-22-web-demo-design.md` in the game's repo (`two-for-five`). Changing its direction needs Mike's sign-off.
- `js/rules/` is the game with no drawing, held to the app's own test cases. `js/layout.js` says where things sit, `js/hands.js` is one finger, `js/draw.js` draws, `js/main.js` runs the screens.
- `assets/` is exported from the game's repo and never edited by hand: `art-source/export_web.py` and `WebExportTests`. The demo's own numbers are in `demo.json`; after changing them, run `node tools/bot.js`.
- The 8-bit rule: whole-number scaling, hard edges, the game's palette and pixel fonts, no gradients, blur or transparency.
- Copy rules: no band, member or song names from real life, no venue names, no drugs or alcohol or lot slang, nothing implying endorsement. Say 8-bit, not NES.
- No trackers, cookies or outside requests. 300 KB or less before someone can play.
- Test on a real phone, held upright, before shipping a change to the game.
