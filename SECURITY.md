# Security Policy

## Reporting a vulnerability

Please report security issues privately through
[GitHub's private vulnerability reporting](https://github.com/Exslr/exslr-orbit-enhancer-for-gemini/security/advisories/new)
rather than opening a public issue.

Include the extension version, your browser, and enough detail to reproduce.
You can expect an acknowledgement within a few days.

## What this extension can access

It runs only on `https://gemini.google.com/*`, the one site the browser lists it
as able to access. It requests one permission, `storage`. The popup's own access
to gemini.google.com is optional and requested at the moment you press refresh
there.

Everything runs locally. Nothing is sent anywhere except to gemini.google.com, and
the requests it makes are the same ones the site already makes for itself: your
usage limits (`jSf9Qc`) and the open conversation (`hNvQHb`). A refresh pressed in
the popup also loads Gemini's app page, for its request token and the account's
email, before asking for usage.

## What is stored

These keys in local extension storage, never transmitted:

- `gc:usageSnapshot:N`, one per signed-in account — that account's last usage
  reading, its plan name, its number (`1` for `/u/1`) and its email address, read
  from the Gemini page's own data so the popup's account picker can name it. The
  email is never put in `gc:diag` or a bug report. An account with no reading for
  30 days is deleted when the popup next opens
- `gc:popupAccount` — which account you last picked in the popup
- `gc:settings` — on-page widget toggles, context counting mode, reading width,
  composer preferences, theme, language, and optional default model / thinking level
- `gc:folders` — user-created local sidebar folders storing folder names and
  chat ID/title/relative-path references (never message bodies)
- `gc:snippets` — user-authored reusable prompt templates, tags, and optional
  folder links
- `gc:pastedFileTokens` — exact local token counts for `.txt` attachments created
  by Smart Paste so weighted context counting stays accurate
- `gc:knownModels` / `gc:knownThinkingLevels` — short labels observed in Gemini's
  model picker so the popup can list them
- `gc:diag` — Gemini's build label, the theme, which page anchors were found, your
  plan label, which of the extension's elements are showing, where the last usage
  reading came from, the account number, and the last few error messages. No
  conversation ids or text; shown to you in a bug report only if you file one
- `gc:feedbackDraft` — an unsent bug report, cleared once the issue is opened
- `gc:pastePrompted` — a boolean recording whether the one-time Smart Paste `.txt` offer toast has been shown
- `gc:supportNudge` — a local install timestamp (`firstSeenAt`) and dismissal flag (`dismissed`) for the one-time 7-day support reminder in the popup

**No conversation message bodies are stored.** Chat exports and local JSON
backups (`<= 2 MiB`, schema-validated and prototype-safe sanitized before restore)
stay strictly on your device and are never uploaded.

## Boundaries in the code

- The page-world bridge accepts messages only from its own window and Gemini's own
  origin, and addresses replies to that origin instead of broadcasting them.
  Nothing in the extension is web-accessible, so no page can load its files
- The bridge answers exactly two kinds of request, looked up as its own properties
  only, so no other RPC can be reached through it
- Conversation ids are checked against Gemini's hex id pattern, and the account
  number against digits only, before either reaches a URL, so a crafted message
  cannot point a request anywhere else
- Gemini's request token is read from the page for each request and sent only to
  gemini.google.com. It is never stored, logged or posted across to the content
  script
- Error messages kept for bug reports are cut to 80 characters with anything in
  quotes blanked, so a message that quotes page text cannot carry it out
- No `eval`, no `new Function`, no `innerHTML` in shipped code. Page text reaches
  the UI as text only
- No credentials are bundled. The feedback button opens a prefilled GitHub issue
  rather than filing one, precisely so no token has to ship inside the extension

`npm test` includes a security suite that fails if any of the above regresses.

## Build and dependency policy

The extension ships **no runtime dependencies**. The only packages in
`package.json` are ESLint and a SARIF formatter, used to test and lint.

- `.npmrc` sets `ignore-scripts=true`, and every CI install runs
  `npm ci --ignore-scripts`, so no dependency can execute code at install time
  on a contributor's machine or in a workflow
- `package-lock.json` pins every package by version and SHA-512 integrity, all
  from the public npm registry
- Every GitHub Action is pinned to a commit SHA rather than a tag, so an action
  cannot be changed underneath a build by repointing its tag
- `npm test` fails if any of the above regresses

## Third-party code

Two files are vendored, each pinned by SHA-256 in `THIRD_PARTY_NOTICES.md`: the
`o200k_base` tokenizer at `src/vendor/o200k_base.js`, and the Google Sans Flex
font for the popup at `src/vendor/google-sans-flex-latin.woff2` (Latin subset). The
extension bundles them and fetches nothing at runtime.

Neither appears in a package manifest, so Dependabot does not watch them; each is
re-pinned by hand when its version changes, and `npm test` fails if a file and its
recorded hash disagree.
