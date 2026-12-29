# @efa-one/sdk

Official SDK for building **efa-one apps**. It is the integration layer every app
embeds to become a first-class citizen of the platform: authentication against the
kernel, clients for the platform services, and the frontend IPC / i18n toolkit for
iframe embedding.

## Two entry points

The SDK is a mix of server- and browser-side code, so it is split into two
sub-paths — this keeps `express` out of the frontend and `react` out of the backend:

| Import | Runs in | Contains |
|---|---|---|
| `@efa-one/sdk/backend` | Node/Express | Auth + token exchange (`requireAuth`, `createExchangeRouter`, `requireInternalOrAuth` …), health router, service discovery + gateway client (`serviceClient`, `resolveService`), clients for audit/reporting/mail/notifications, permission resolution/registration (`getUserPermissions`, `registerPermissions`, `checkPermission`), platform-admin check (`isPlatformAdmin` — top permission `efa-all`, legacy `converge-admin` accepted until Q1-2027; `requireAdmin`/`requireAdminOrPermission` use it), capability registry (`registerApiMetadata`), backend i18n |
| `@efa-one/sdk/frontend` | Browser/React | postMessage IPC (`registerAppInfo`, `sendAtStart`, `navigateToApp`, `notifyRouteChange` …), react-i18next factory (`initI18n`), platform-admin check (`isPlatformAdmin`, `PLATFORM_ADMIN_PERMISSIONS`), `DevHeader` |
| `@efa-one/sdk/frontend/ui` | Browser/React | The efa-one design-system kit. Forms: `FormField`, `Input`, `Textarea`, `Select`, `Combobox` (searchable), `SearchInput`, `SecretInput` (API keys and passwords), `Checkbox`/`CheckboxGroup` (selection and consent), `RadioGroup`, `SegmentedControl`, `Switch` (on/off settings), `DateTimeField`, `FileDropzone`. Feedback and display: `Alert`, `Toast`, `Badge`, `Spinner`, `Progress`, `Skeleton`, `EmptyState`, `Card`, `Avatar`, `CopyButton`, `Collapsible`, `Separator`, `Kbd`. Navigation and overlays: `Tabs`, `Breadcrumb`, `Pagination`, `Dialog`, `SidePanel`, `ConfirmDialog`, `Popover`, `DropdownMenu`, `Tooltip`, `RecordDialog` with `useRecords` (ready-made list/create/edit/delete flow) and `ConfirmDeleteDialog`, and the **`DataTable`** (sortable/filterable/groupable list with draggable, resizable columns, a per-user persisted view and CSV/Excel export of the current view; reflows to stacked cards below 640px). Also exports `useIsMobile` — the platform-wide 640px breakpoint hook. Ship its companion CSS once: `import '@efa-one/sdk/frontend/ui/styles.css'` |
| `@efa-one/sdk/frontend/format` | Browser | Platform-wide date/time display — `formatDate` (`01.09.2026`), `formatDateTime` (`01.09.2026, 11:05`), `formatTime`, `formatFileStamp`, `localeForLanguage`. Always use these instead of `toLocaleDateString`/`toLocaleString`: without an options object those render `1.9.2026`, and without a locale argument they follow the browser language (`9/1/2026`) |
| `@efa-one/sdk/frontend/urlState` | Browser/React | `useUrlState(key, fallback, allowed)`: tabs and filters in the address (`?tab=…`), so browser back and reload return to the same view. Needs the optional peer `react-router-dom`; report the route with `notifyRouteChange(location.pathname + location.search)` |
| `@efa-one/sdk/frontend/viewPreferences` | Browser/React | Persistence seam for `DataTable` — `createViewPreferencesClient()` (standard `/api/view-preferences/:listId` adapter) + `useViewPreferences()` |

Every individual module is also reachable directly, e.g.
`@efa-one/sdk/backend/auth` or `@efa-one/sdk/frontend/ipc`.

The `frontend/ui` kit renders against the platform design tokens (`--color-*`,
`--border-radius-*`) and expects Tailwind in the consuming app; `lucide-react` is an
optional peer dependency. Dialogs, menus and tooltips are part of the kit and need no
further package (up to 2.3 they needed `@radix-ui/*`). Tailwind does not scan `node_modules`, so the consuming app's `tailwind.config.js` must list the
kit in `content` — otherwise classes used only inside SDK components (`fixed`,
`z-50`, …) are purged and dialogs render invisibly:

```js
content: ['./index.html', './src/**/*.{ts,tsx}', './node_modules/@efa-one/sdk/frontend/**/*.js'],
```

On Tailwind v4 (`@import "tailwindcss"`), add the path to the CSS entry file
instead: `@source "../node_modules/@efa-one/sdk/frontend/**/*.js";`

> **Note on legacy prefixes:** Some platform-internal identifiers (postMessage
> message types, environment variable names, JWT `iss`) still carry technical
> legacy prefixes from an earlier naming. These are part of the wire protocol
> between app and kernel and are migrated together with the kernel in one
> coordinated step — not unilaterally in the SDK.

## Installation

```bash
# in the app's backend project
npm install @efa-one/sdk express pg jsonwebtoken

# in the app's frontend project
npm install @efa-one/sdk react i18next i18next-http-backend react-i18next
```

The runtime libraries are **optional peer dependencies** — install only the ones
matching the entry point you use. The SDK itself does not bundle them.
`i18next-http-backend` requires **4.0.2 or later**: older releases are covered by
published security advisories (`npm audit` reports GHSA-xvq9-wjp8-hwqf for every
version below 4.0.2). The range stays open upwards like the other peers, so a new
major does not need an SDK release first.

## Usage

```ts
// Backend
import { createExchangeRouter, requireAuth, serviceClient } from '@efa-one/sdk/backend';

app.use('/api/auth', createExchangeRouter());
app.get('/api/items', requireAuth, handler);
```

```ts
// Backend — remove data of users deleted in the kernel (GDPR Art. 17)
import { onUserDeleted } from '@efa-one/sdk/backend';

onUserDeleted(async (convergeIds) => {
  await pool.query('DELETE FROM app_users WHERE converge_id = ANY($1)', [convergeIds]);
});
```

`onUserDeleted` reads the kernel's tombstone list (UUID and time only, kept 90 days)
at startup from the beginning and every 10 minutes afterwards, so an app that was down
or restored from a backup catches up. The handler must be idempotent.

```tsx
// Frontend
import { initI18n, registerAppInfo, DevHeader } from '@efa-one/sdk/frontend';

registerAppInfo({ appName: 'efa-chat', version: __APP_VERSION__ });
```

```tsx
// Frontend — receive the login token from the kernel (inside a mount effect)
import { subscribeConvergeAuth } from '@efa-one/sdk/frontend';

useEffect(() => subscribeConvergeAuth({
  onAuth: async ({ token, serviceKey, theme, language }) => {
    try { await exchange(token, serviceKey); return true; } catch { return false; }
  },
  onTimeout: () => setError('No login received from the platform — reload the page.'),
}), []);
```

The app asks for the token itself (`CONVERGE_AUTH_REQUEST`) as soon as its listener
is attached and repeats the request with backoff. Waiting passively for the kernel's
push is not enough: the push goes out in a fixed window after the tile opens, and an
app that needs longer to mount (cold cache, slow connection) would miss it and spin
forever.

```tsx
// Frontend — a fully-featured list in a few lines
import { DataTable, type ColumnDef } from '@efa-one/sdk/frontend/ui';
import { createViewPreferencesClient } from '@efa-one/sdk/frontend/viewPreferences';
import '@efa-one/sdk/frontend/ui/styles.css';

const viewPrefs = createViewPreferencesClient({ apiBase: getApiBase }); // create once
const columns: ColumnDef<Item>[] = [
  { id: 'name', label: 'Name', accessor: (r) => r.name, filter: { type: 'text' } },
  { id: 'status', label: 'Status', accessor: (r) => r.status },
  { id: 'created', label: 'Angelegt', accessor: (r) => r.createdAt, type: 'date' }, // → 07.10.2026
];

<DataTable listId="items.list" rows={items} columns={columns} rowKey={(r) => r.id} persistence={viewPrefs} />
```

Columns added later show up in views users saved before (at their natural position) — no
need to bump `DEFAULT_VIEW_VERSION` and reset everyone's view. Grouped lists open collapsed;
pass `groupsDefaultExpanded` (e.g. with `initialPrefs={{ groupBy: ['category'] }}`) to start
with every group expanded while keeping groups the user collapses closed.

## Build your first app

This repo ships a ready-to-copy app scaffold under [`template/`](./template) — the fastest
path to a working efa-app. It already wires up auth, health, service discovery,
audit/reporting, IPC and i18n against this SDK, so you write business logic only. No extra
tooling (and no Claude Code) required — clone the repo, then:

```bash
cp -R template efa-myapp
cd efa-myapp && rm -rf .git && git init
npm --prefix backend install && npm --prefix frontend install
docker compose up -d --build
```

See [`template/README.md`](./template/README.md) for the full walkthrough — stack variants
(3-container/PostgreSQL vs. single-container/SQLite), the intake questions, permission
registration, and the README chapters every app must keep.

## Build the SDK itself

Plain `tsc`, no bundler. Two targets:

```bash
npm install          # devDeps + peer libs for the typecheck
npm run build        # backend/ (CJS) + frontend/ (ESM), each with .d.ts
npm run typecheck    # type check only, no emit
```

- `backend/` — CommonJS (`module: commonjs`)
- `frontend/` — ESM (`module: esnext`, `moduleResolution: bundler`), marked via
  `frontend/package.json` as `{"type":"module"}`; app bundlers (Vite) consume it
  directly.

The flat output layout (`backend/` + `frontend/` at the package root) is a
deliberate choice so that consumers using `moduleResolution: node` (node10) can
resolve the subpath imports physically — without having to change their tsconfig.

## Quality gates (CI)

Every push and pull request runs the full gate; the same gate also runs as a
prerequisite job of the release workflow, so a `v*` tag can never publish a state
that a PR would have rejected.

| Workflow | Runs on | What it enforces |
|---|---|---|
| `build-check.yml` | push (`main`, `development`), PR, called by `publish.yml` | `tsc` typecheck (sources **and** `test/` + `scripts/`), Vitest **with coverage thresholds**, ESLint, full `npm run build` (incl. the ESM specifier gate), plus `npm ci` **and** `npm run build` in both `template/` scaffolds |
| `security.yml` | push, PR, weekly (Mon 06:00 UTC) | `npm audit --audit-level=high` and a copyleft license gate (GPL/AGPL/LGPL) across all three npm directories, Trivy filesystem scan (HIGH/CRITICAL, **including devDependencies** — without that switch Trivy skips them and the scan would be structurally empty here), Trivy misconfig/secret scan (report-only) |
| `publish.yml` | `v*` tag | builds and packs in one job, then a second job that installs nothing checks name, version (= tag) and content of that file and publishes it via OIDC trusted publishing |
| `dependabot.yml` + `dependabot-automerge.yml` | weekly | grouped minor/patch dependency PRs for the SDK, both scaffolds, the scaffold's Docker base images and the GitHub Actions themselves. Auto-merge is present but dormant — see the header comment in the workflow for the three settings that arm it |

Run the blocking gates locally before pushing:

```bash
./scripts/ci-local.sh    # mirrors build-check.yml + security.yml (Trivy via docker if not installed)
```

Coverage uses a two-level ratchet (global floor + per-file gates on the modules that
are deliberately tested); see `vitest.config.ts`. When new tests raise coverage, raise
the thresholds — never lower them.

**TypeScript is pinned to exactly `6.0.3`.** That is the last JS-based line;
`typescript-eslint` does not support the native 7.0 compiler and aborts the entire lint
run under it. Dependabot is configured to never propose a TypeScript major.

## Versioning

SemVer. Consuming apps pull new versions with `npm update @efa-one/sdk`. A major (2.0.0)
is never picked up by `^1.x` and not by the Dependabot group `minor-and-patch`: each app moves
to it on purpose (`npm install @efa-one/sdk@^2.0.0`) together with the migration steps of that
major.

**Kernel compatibility — 1.17.0 needs an up-to-date kernel.** Since 1.17.0 the
`app_session` cookie is bound to the kernel session and `requireAuth` checks it
live via the kernel endpoint `GET /api/internal/sessions/:jti/status`. Against a
kernel without that endpoint, every authenticated request fails closed with
`503 Session service unavailable`. Roll out the kernel first, then apps on 1.17.
Sessions issued by an older SDK are rejected once (401) and renewed on the next
iframe load.

**1.18.0 — auth handshake on request.** `subscribeConvergeAuth` sends
`CONVERGE_AUTH_REQUEST` to the kernel. It works against any kernel: an older kernel
ignores the request and its fixed-window push reaches the app as before; a current
kernel answers the request directly. No rollout order.

**1.19.0 — readable signal colors (WCAG AA).** `styles.css` now defines
`--color-danger-text`, `--color-warning-text`, `--color-success-text` and
`--color-primary-text`: the semantic color mixed toward `--color-text-primary`, so
they darken in light themes and lighten in dark ones and follow every kernel theme,
including custom ones, plus the classes `.signal-text-danger|warning|success|primary`.
`Badge`, `Alert`, the danger item of `DropdownMenu` and the DataTable filter icon use
them for text; fills and borders keep the pure signal color. These colors come from
classes in `styles.css`, not Tailwind arbitrary values, so they work even when the
app's Tailwind does not scan the SDK — but `Alert` now needs the `styles.css` import
like `Badge` already did. No kernel change and no rollout order. Apps should switch their own
signal-colored text (`text-[var(--color-danger)]`, orange links) to the `-text`
tokens.

**1.20.0 — columns you can move and resize, date columns.** In the DataTable header,
each column has a grip (right side, on hover) to drag it to a new position and a
handle on its right edge to drag its width; double-click the handle (or „Standardbreite"
in the column menu) to go back to the code default, arrow keys resize from the keyboard.
Order and widths persist per user with the rest of the view (`columnWidths` in the
stored JSON, no version bump, existing saved views stay). New `ColumnDef.type`:
`'date'` renders `DD.MM.YYYY`, `'datetime'` `DD.MM.YYYY, HH:MM` (via `format.ts`), sorts
chronologically, groups by day and lets the text filter match the displayed form.
`Date` values without a `type` are formatted as dates too. Custom `cell` renderers stay
the app's job: use `formatDate`/`formatDateTime`, never `toLocaleDateString` (that is
where `7.10.2026` comes from). No backend or kernel change.

**1.21.0 — new columns in old views, groups that start open.** A column added to
`columns` after a user saved their view now appears in that view at its natural position
(and stays hidden if it has `defaultVisible: false`), and can be dragged like any other —
before, it was missing until the user reset the view. New prop `groupsDefaultExpanded`:
groups start expanded; groups the user collapses stay collapsed. No backend or kernel
change.

**1.22.0 — export the current view.** The DataTable's gear menu now has „Excel" and
„CSV" buttons. Both export exactly what the user sees: filtered and sorted rows (in
group order when grouped, collapsed groups included), visible columns in their order.
CSV uses `;` as separator, `,` as decimal mark and a UTF-8 BOM, so German Excel opens
it by double-click; text that starts like a formula is prefixed with `'`. The .xlsx is
written without a dependency (stored ZIP): bold, light-grey header row with thin
borders, frozen, with autofilter; numbers and dates are real Excel values
(`dd.mm.yyyy`). Values come from `accessor`, not from `cell`; multi-select filter
codes are exported as their labels. New `ColumnDef` fields `exportValue` (own export
value) and `exportable: false` (leave out, e.g. action columns), new props
`exportFileName` (default: `listId`, plus a timestamp) and `exportable={false}` (hide
the export, e.g. without an export permission). `toCsv`/`toXlsx`/`downloadFile` are
exported for app-side use. CSV is CSV: Excel turns `01067` into `1067` and long digit
strings into `1,23E+18`, and shows the `'` in front of `+49 …` — point users to the
Excel export for such data. No backend or kernel change.

**1.23.0 — Q4-2026 security bundle, `efa-all`.** Needs **Kernel ≥ v1.1.0**.
- `efa-all` is the top permission (was `converge-admin`). `isPlatformAdmin(keys)`,
  `PLATFORM_ADMIN_PERMISSION(S)` and the admin guards accept `efa-all` **or**
  `converge-admin` until Q1-2027.
- Exchange rejects purpose-bound tokens (`purpose`/`serviceKey`), `gw` other than
  `'app'`, `forcePasswordChange` and `tenant !== 'default'` (`classifyPlatformToken`);
  `gw: 'app'` only with gateway provenance for this app.
- In production (`NODE_ENV=production`) `app_session` lives on `/apps/<SERVICE_KEY>/`
  instead of `/`; the exchange removes an old `/` cookie unless the name is the generic
  `app_session`. Apps still on the generic name set `APP_SESSION_COOKIE_NAME=<key>_app_session`.
- `requireRegistryKey`/`requireInternalOrAuth`/`requireInternalOrAdminOrPermission` take
  `{ allowedCallers }`, set `req.callerService`, accept provenance tokens for 60 s and only
  once (`jti`).
- `APP_SESSION_SECRET` missing or a placeholder aborts the start in production, shorter
  than 32 bytes warns (`APP_SESSION_SECRET_STRICT=true` aborts).
- `serviceClient` no longer retries 4xx (`ServiceClientError`), has `timeoutMs`;
  permission lookups time out after 5 s. `isFromPlatformParent` also checks `event.origin`.
- Peer range `i18next-http-backend >=4.0.2`; DataTable bulk bar says „Auswahl aufheben".

**1.24.0 — wider dialogs.** No kernel or backend change.
- `Dialog` defaults to `size="3xl"` (768 px) instead of `md` (448 px), exported as
  `DEFAULT_DIALOG_SIZE`; on small screens it keeps 1 rem margin on each side.
- `RecordDialog` takes `size` and uses the same default.
- After the bump every dialog without `size` is 768 px wide. Give short confirmations
  ("Wirklich löschen?") `size="sm"`.

**1.25.0 — dismissible banners, top scrollbar.** No kernel or backend change.
- Every `Alert` shows a close „×" top right by default. With `onDismiss` nothing
  changes. Without it the banner hides itself and shows again when its text changes.
  `dismissible={false}` removes the „×" for notices that must stay.
- Messages from app state (errors, results) need `onDismiss`: without it, a closed
  banner stays hidden when the app sets the same text again in one handler or when
  the content is JSX. After the bump, add `onDismiss` (and `onErrorDismiss` on
  `RecordDialog`) wherever such banners lack it.
- `DataTable`: when the grid is wider than its container, a second horizontal
  scrollbar sits above the table and scrolls in sync with the bottom one. Not on
  mobile. The border moved to an outer wrapper.

**2.0.0 — `allowedCallers` and `jti` are mandatory (major, breaking, efa #402).** Needs
**Kernel ≥ v1.1.0** (efaware/efa_kernel#106 mints every provenance token with a `jti`;
contained in v1.1.0-rc.6 and later, so also in v1.1.1). No frontend change, no other API
change against 1.35.0. **Apps must move to `^2.0.0` explicitly** — `^1.35.0` and Dependabot's
`minor-and-patch` group (auto-merge) never pick it up. In the efaware apps Dependabot offers it
after 14 days in the `majors` group PR, which is never auto-merged; merge it only together with
the guard migration below. The frontend needs no change and may stay on 1.x.
- Every guard that accepts service calls must name its callers. `ProvenanceGuardOptions.allowedCallers`
  is required: a list of service keys, or `ANY_SERVICE` for „every service authenticated by the
  gateway“. New exports `ANY_SERVICE` (`'*'`) and `KERNEL_CALLER` (`'converge_kernel'`).
- `requireRegistryKey(options)` / `requireInternalOrAuth(options)` only exist as factories.
  Without `allowedCallers` they throw at route setup. Mounted bare as middleware
  (`router.use(requireRegistryKey)`, typically with `as any`) they answer **500**
  `{ code: 'allowed_callers_required' }` on every request and log the mistake once.
  Express' types accept the bare form (as an error handler `(err: any, …)`), so this one is
  only caught at runtime — the smoke test of the first internal call shows it.
- `requireInternalOrAdminOrPermission(options, ...keys)`: options first and mandatory. The
  old form with permission keys only is a type error and throws at route setup.
- `verifyServiceProvenance(req, options)`: `options` is required; without a valid allowlist it
  returns `{ ok: false, reason: 'misconfigured' }` for every request.
- Provenance tokens without `jti` are rejected (401 on `requireRegistryKey`; the
  `requireInternalOr*` guards fall back to the user path). The first one is logged once per
  process with a hint to an outdated kernel.
- `logAudit(event, payload, token?)`: the `token` argument is `@deprecated` and ignored. Until
  1.35 it went to the kernel as `Authorization: Bearer`; the kernel authenticates audit events
  by the service key only and never read it, so the usual `req.cookies?.app_session` just
  left the app for nothing. Put the acting user into the payload as `userId`.

*Migration per app* (backend only):
1. Kernel of every target instance ≥ v1.1.0. Then `npm install @efa-one/sdk@^2.0.0` in
   `backend/`, lockfile under `linux/amd64`.
2. Find every guard: `grep -rnE "requireRegistryKey|requireInternalOr|verifyServiceProvenance" backend/src`.
3. Decide per route who calls it (look at the callers' `serviceClient.call('<your_key>', …)`):
   ```ts
   import { ANY_SERVICE, KERNEL_CALLER } from '@efa-one/sdk/backend/auth';

   // before                                         // after
   router.use(requireRegistryKey);                   router.use(requireRegistryKey({ allowedCallers: ['converge_chat'] }));
   router.use(requireRegistryKey as any);            router.use(requireRegistryKey({ allowedCallers: ANY_SERVICE }) as any); // open to all apps on purpose
   router.post('/x', requireRegistryKey, h);         router.post('/x', requireRegistryKey({ allowedCallers: [KERNEL_CALLER] }), h);
   requireInternalOrAuth                             requireInternalOrAuth({ allowedCallers: ['converge_chat'] })
   requireInternalOrAdminOrPermission('app.read')    requireInternalOrAdminOrPermission({ allowedCallers: ['converge_chat'] }, 'app.read')
   ```
   Callers: `converge_kernel` for MCP tools run by the kernel agent and for kernel queries
   (usage, AI-log export); `converge_chat` for tools the efa chat agent runs; otherwise the
   calling app's service key. `converge_access`/`converge_registry`/`converge_audit` are kernel
   targets, never callers. `ANY_SERVICE` only where every app may call on purpose.
4. App wrappers that re-export or wrap the guards (`middleware/auth.ts`) take the options
   and pass them through, e.g.
   `export const requireInternalOrAdminOrPermission = (o: ProvenanceGuardOptions, ...keys: string[]) => sdk(o, ...keys, PLATFORM_ADMIN_PERMISSION)`.
5. If the app re-exports `ANY_SERVICE`/`KERNEL_CALLER` from its `middleware/auth` (recommended,
   routes import from there), its test mocks of `middleware/auth` mock the factory and the constants:
   `requireRegistryKey: () => (_q, _s, next) => next(), ANY_SERVICE: '*', KERNEL_CALLER: 'converge_kernel'`.
6. Drop the third argument of `logAudit(…, req.cookies?.app_session)`; add `userId: req.user?.convergeId` to the payload.
7. `tsc --noEmit`, unit tests, then start the container: a forgotten bare guard throws at
   start or answers 500 on the first internal call. Check one real S2S call over the gateway.

**1.35.0 — phones and tablets.** No kernel or backend change, no new dependency. Only
`max-sm:`, `h-dvh` and an arbitrary media variant, so it works in apps with Tailwind 3.4 and 4.
- Text fields (`Input`, `Textarea`, `Select`, `SearchInput`, `SecretInput`, `Combobox`) use 16 px on touch
  devices (`any-pointer: coarse`, so also an iPad with trackpad) and stay at 14 px with a mouse. Below 16 px
  iOS Safari zooms into the page on every tap and stays zoomed. Apps that set 16 px themselves in CSS can
  drop that rule.
- `Dialog` (and with it `RecordDialog`) becomes a full-screen sheet below `sm` for every size except `sm`
  and `md`: no outer margin, height of the visible area (`dvh`), the body grows so the footer sits at the
  bottom, header and footer keep clear of the notch and the home bar (`env(safe-area-inset-*)`). Short
  dialogs (`ConfirmDialog`, `size="sm"`/`"md"`) stay a centred card. Above `sm` nothing changes.
- The centred dialog caps its height at `90dvh` instead of `90vh`, so on phones the footer no longer
  slides under the browser toolbar.

**1.34.0 — eye on the secret field.** No kernel or backend change, no new dependency
(`lucide-react` was already an optional peer).
- `SecretInput` shows an eye on the right as soon as the user has typed something
  („Eingabe anzeigen“ / „Eingabe verbergen“, `aria-pressed`, marker
  `data-efa-action="reveal"`). It reveals only the new input: while the mask of a stored
  secret is shown, or the field is empty or disabled, there is no eye, and the stored
  value never comes back from the backend anyway. Emptying the field hides it again.
  `revealable={false}` turns the eye off.
- `className` now applies to the wrapper around the field (width), like `SearchInput`.
- `styles.css` hides Edge's own reveal button on the field, so there is only one eye.
- Apps drop their own password fields with an eye and use `SecretInput` for every
  password, API key and client secret.

**1.33.0 — secret field.** No kernel or backend change, no new dependency.
- `SecretInput` for API keys, passwords and other secrets. With `isSet` (a secret is
  stored) the empty field shows a fixed row of dots (`SECRET_MASK`, 12 characters), so
  the user sees that something is stored without learning its length. Focus selects
  the dots, typing or pasting replaces them; leaving the field empty brings them back.
  `value` stays `''` until the user types, so the app sends the field only when it is
  not empty, as before. Without a stored secret the field is empty.
- Drop hints like „leer = unverändert“ / „leer lassen, um zu behalten“ next to such
  fields: the dots say it. Apps switch over when they are touched anyway.
- Markers: `data-efa-field="secret"`, `data-efa-secret="set" | "empty"`.

**1.32.0 — complete form and display kit.** No kernel or backend change, no new dependency.
- Forms: `FormField` (label, required star, hint, error; the fields inside take over `id`,
  `aria-describedby`, `aria-invalid`, `required`, `disabled`) and `FormSection`; `Textarea`,
  `Select` (native, with `options`/`placeholder`/`onValueChange`), `Combobox` (searchable
  select for long lists, local or server search), `SearchInput`, `Checkbox` + `CheckboxGroup`,
  `RadioGroup`, `SegmentedControl` and `FileDropzone` (type/size/count check). `fieldClassName()`
  gives native fields the same look.
- `Input` forwards its `ref` (also on React 18), takes `invalid` and styles disabled and
  read-only fields. Visual change: none in the normal state.
- Feedback and display: `ToastProvider` + `useToast` (short confirmations bottom right,
  also above dialogs), `Spinner`, `Progress`, `Card`, `Avatar`, `CopyButton` (with fallback
  when the clipboard API is blocked in the iframe), `Collapsible`, `Breadcrumb`, `Pagination`,
  `Separator`, `Kbd`.
- `Popover` and the `Combobox` list use the native Popover API (top layer): they are never
  clipped by a dialog's scroll area and need no further package.
- `Dialog` and `SidePanel` keep open when Escape belongs to an open list or a filled search
  field, and when a toast is clicked.
- `styles.css` has new classes (`.checkbox`, `.radio`, `.progress*`, `.toast*`); apps already
  import it.
- To use toasts, wrap the app once in `<ToastProvider>` (next to `TooltipProvider`).

**1.30.0 — detail pages and confirmations.** No kernel or backend change.
- New components in `@efa-one/sdk/frontend/ui`: `Tabs` + `TabPanel` (tab strip with
  arrow-key navigation, badges, `data-efa-tab`), `SidePanel` (non-modal panel on the
  right; clicks on the page behind it do not close it), `ConfirmDialog` (any
  confirmation, replaces `window.confirm`) and `DateTimeField` (`TT.MM.JJJJ HH:MM`
  instead of `datetime-local`, with `parseDateTimeDe`/`maskDateTimeInput`).
- `ConfirmDeleteDialog` is now a thin wrapper around `ConfirmDialog`; its markers stay
  `confirm-delete`. Its initial focus is on „Abbrechen“, so Enter no longer deletes.
- `Dialog` focuses the first visible input on open, otherwise the dialog itself, never
  a footer button (the last one is often „Löschen“). `initialFocus`: `first-field`
  (default), `primary`, `cancel`, `close` (the X, as before 1.30). The X has
  `aria-label="Schließen"`. `SidePanel` focuses the panel itself.
- Template rules „Dialoge“: one way to close, at most three footer buttons, no
  dialog on top of a dialog.

**1.29.0 — UI reference for coding agents.** No kernel, backend or runtime change.
- The package ships `frontend/ui/REFERENCE.md`: every export of `@efa-one/sdk/frontend/ui`
  with its props and JSDoc, one section per module plus a contents list. It is generated
  from the type declarations on every build (`scripts/ui-reference.mjs`) and capped at
  6 KB per section, so an agent reads the one section it needs instead of the compiled
  sources in `node_modules`. efa studio puts it into every workspace as `.efa/sdk-ui.md`.
- The frontend `.d.ts` files keep their JSDoc (`removeComments: false`); editors now show
  the prop documentation on hover.

**1.28.0 — Test markers for the efa studio click test.** No kernel or backend change.
- `RecordDialog`, `ConfirmDeleteDialog` and `DataTable` carry `data-efa-*` attributes:
  `data-efa-dialog` (`record` | `confirm-delete`) and `data-efa-mode` on the dialog content,
  `data-efa-action` (`save`, `edit`, `cancel`, `close`, `confirm-delete`) on the footer
  buttons, `data-efa-list` (the `listId`) on the table and `data-efa-row` (the `rowKey`) on
  each row. efa studio drives the create → save → edit → delete flow with them before it
  reports an app as done. Nothing changes visually.
- `Dialog` takes `dataAttributes` (`data-*` only) for its content element.

**1.27.1 — `DataTable`: small radii for small controls.** No kernel or backend change.
- Filter fields, icon buttons, the header button and the drag grip use `--border-radius-sm`
  instead of `--border-radius-md`; the 16×16 box in the multi-select filter is capped at
  4 px. Apps with soft corners (efa studio: 8/12/16 px) no longer get round boxes that look
  like radio buttons or pill-shaped inputs. With all tokens at 3 px (kernel, older apps)
  nothing changes.

**1.27.0 — `useRecords`: edit first, read-only without permission.** No kernel or backend change.
- `editable` (default `true`): `false` opens records read-only, no pencil, no PUT
  (`editable: can(user, 'write')`).
- `openIn: 'edit'`: a click on a record opens the form directly (with `editable`); default
  `'read'` keeps read → pencil → edit.
- `dialogProps` now carries `mode`, `onModeChange` and `readOnly`; do not pass them yourself.

**1.26.0 — `useRecords`, `ConfirmDeleteDialog`, `Switch`.** No kernel or backend change.
- `useRecords({ endpoint, apiBase, emptyForm, toForm, toPayload?, required?, validate? })`
  runs the whole records flow: load the list, open for create (`openCreate`) or read
  (`openRecord`), save (`POST <endpoint>` or `PUT <endpoint>/:id`, `updateMethod: 'PATCH'`
  optional), delete after confirmation (`DELETE <endpoint>/:id`), reload after each write,
  server messages `{ "error" }` as banner. Spread `dialogProps` into `RecordDialog` and
  `deleteDialogProps` into `ConfirmDeleteDialog`. The logic itself is
  `createRecordsController` (no React, for tests or other frameworks).
- Use it instead of hand-written `save()` functions: one found in a generated app returned
  early for `{ id: 'new' }`, so „Erstellen" never sent anything and no type check noticed.
- `ConfirmDeleteDialog`: delete confirmation, `size="sm"`, error banner.
- `RecordDialog` takes `readOnly` (no pencil, no „Bearbeiten“, e.g. without write
  permission); `RecordDialogProps` is exported.
- `Switch`/`SwitchControl` for on/off values (checkboxes only for row selection and
  confirmations).

**1.23.0 in detail — exchange, cookie and S2S hardening.**
Needs a kernel with efaware/efa_kernel#106 and #107 first (gateway exchange token
`gw: 'app'`, provenance `jti`, cookie filter). Then:

- `POST /api/auth/exchange` rejects tokens with `purpose` or `serviceKey` (delegation,
  RAG, run-as), with a `gw` other than `'app'`, with `forcePasswordChange: true` and with a
  tenant other than `default` (`classifyPlatformToken`). The gateway exchange token
  (`gw: 'app'`) is accepted only together with the gateway's provenance token for this app
  (`sub=converge_kernel`, `aud=SERVICE_KEY`), so an app that received one cannot replay it
  at another app. Kernel first: before efaware/efa_kernel#106 tokens carry no `gw`.
- `app_session` lives on `/apps/<SERVICE_KEY>/` instead of `/` when `NODE_ENV=production`
  (every app image sets it); `/` otherwise, `APP_SESSION_COOKIE_PATH` overrides (set it to
  `/` to run a built image locally without the gateway). With an app-specific cookie name
  the exchange deletes a legacy cookie on `/`; the generic `app_session` is left alone,
  it may belong to another app.
- `requireRegistryKey({ allowedCallers })`, `requireInternalOrAuth({ allowedCallers })`,
  `requireInternalOrAdminOrPermission({ allowedCallers }, ...keys)`; the plain forms kept
  working until 1.35 (since 2.0 `allowedCallers` is mandatory). `req.callerService` carries
  the verified caller. Provenance tokens older than 60 s are rejected, each `jti` is accepted
  once per app (in-memory, bounded); tokens without `jti` (older kernel) passed until 1.35.
- `APP_SESSION_SECRET`: missing or placeholder → `createExchangeRouter` throws at startup
  in production (outside production it logs, so test suites that build the router before
  setting env keep working); shorter than 32 bytes → warning, start abort with
  `APP_SESSION_SECRET_STRICT=true`.
- `requireInternalOrAdminOrPermission` throws when an options object is not the first
  argument (it would otherwise be ignored silently).
- `serviceClient` no longer retries 4xx (`ServiceClientError` with `status`), new
  `call(…, body, { timeoutMs })`; permission lookups time out after 5 s.
- `registerPermissions` no longer falls back to `CONVERGE_REGISTRY_URL` +
  `/api/registry/services/:key/permissions` (that kernel route always answered 500 and is
  removed in efaware/efa_kernel for efa #287); without `CONVERGE_GATEWAY_URL` it logs and
  skips. `options.registryBaseUrl` is ignored.
- `isFromPlatformParent` also checks `event.origin === window.location.origin`. The kernel
  embeds SDK apps same-origin under `/apps/<key>/`; an app embedded from a foreign origin
  no longer accepts platform messages.

**2.4.0 — no more `@radix-ui/*`.** `Dialog`, `SidePanel`, `DropdownMenu` and `Tooltip` are now
our own code with the same exports, props, classes, `data-state`/`data-side` attributes and
keyboard behaviour. The three `@radix-ui/*` peer dependencies are gone: after the update, remove
`@radix-ui/react-dialog`, `-dropdown-menu` and `-tooltip` from the app's `package.json`, unless
the app imports them itself. For apps that do, the replacements are:

- own dialog shapes: `import { DialogPrimitive } from '@efa-one/sdk/frontend/ui'` (`Root`,
  `Trigger`, `Portal`, `Overlay`, `Content`, `Title`, `Description`, `Close`),
- unstyled menu entries inside `DropdownMenu.Content`: `DropdownMenu.PlainItem` (with `asChild`),
- tooltip timing: `TooltipProvider` takes `delayDuration` and `skipDelayDuration`.

Two differences: focus now also returns to the last element for dialogs without a `trigger`, and
a tap next to an open menu closes only the menu instead of also hitting what is below it.
The CSS variables `--radix-dropdown-menu-content-available-height` (and `-width`,
`-trigger-width`, `-trigger-height`) keep their names. No kernel change and no rollout order.
An app may keep its own `@radix-ui/*` overlays (select, alert dialog): one that opens above an SDK
dialog owns click, focus and Escape until it closes.

**2.5.0 — phones and tablets.** `ui/styles.css` now also covers the app's own markup: no zoom on
double tap (pinch zoom stays), and on iOS every text field, select and textarea is 16 px, so Safari
no longer zooms in on focus. Toasts stay above the home indicator. Notch and home indicator around an
embedded app are handled by the kernel. Apps get this with the version bump, there is nothing to
change. Remove your own `maximum-scale=1` or `user-scalable=no` from `index.html`, they block pinch zoom.
A field that is meant to be larger needs its size as an inline `style`, a class such as `text-2xl` loses.
Tooltips: `skipDelayDuration={0}` now also keeps the delay when the pointer moves straight from one
open tooltip to an adjoining trigger.
Dialogs opened from a menu or from another dialog keep keyboard focus in Safari, also with Shift+Tab.

Also in 2.5.0, all optional and without a kernel change:

- **Radius by meaning.** The platform now uses 8/12/16 px for `--border-radius-sm|md|lg` (before: 6/8/12).
  The kit still takes its corners only from the app's own tokens, so an app that keeps its values keeps its
  look. What moved to the right token: `DateTimeField` and the pencil in `RecordDialog` use `sm` like every
  other control, `Popover` and the `Combobox` list use `lg` like `DropdownMenu`, `SidePanel` is rounded on
  its free edge, `Kbd` is capped at 4 px. `Dialog` and `SidePanel` clip their content at the corners.
- **`DataTable`:** `selection.isSelectable(row)` leaves rows without a checkbox and out of “Alle”;
  `rowStyle(row)` adds a style per row and to the header of the group that contains it. The column and
  header menus scroll when the window is too low for them, so “Zurücksetzen” stays reachable.
- **`Dialog`:** `headerExtra` (fixed area below the title, for example `Tabs`), `height="fill"` (fixed
  height, no jump between tabs), `size="6xl"`. A dialog above another dialog now dims the lower one. The footer wraps on narrow screens.
- **`Tabs`:** `hasError` per item shows a red dot.

An app that switches to 8/12/16 px sets the three tokens and then checks its own classes: buttons and
fields that use `rounded-md` belong on `rounded-sm`, menus and dialogs on `rounded-lg`.

**2.6.0 — tables and tabs on the phone.** No API, kernel or backend change.

- **`DataTable` up to 640 px:** the gear menu now also sorts and filters. Active filters are listed above the
  rows as “Filter aktiv” with “Filter aufheben”, including those of hidden columns and those saved on the desktop.
  A card shows label and value side by side and leaves out empty values (`–` counts as empty, also inside plain
  elements). A cell rendered by your own component always counts as filled; return `null` or `–` from `cell` directly
  if the row should disappear.
- **`Tabs`, `SegmentedControl`:** arrow keys, Home and End with Alt, Ctrl, Cmd or Shift are left to the browser
  (Alt/Cmd + arrow is “back”).
- **`Tabs`:** the active label uses `--color-primary-text` and meets 4.5 : 1 in every built-in theme; the underline
  keeps the primary colour. The fade at the right edge shows only while there are more tabs to the right.

## License

[Apache-2.0](./LICENSE) — permissive with a patent grant, so customers and partners
can build efa-one apps without friction.
