# Desktop releases

7TXT and Yedit are versioned independently. Downloads for both are available at
<https://github.com/gokcol/Editor/releases>.

| Platform | Package | Runtime |
| --- | --- | --- |
| macOS 12 or newer | One universal `.dmg` per app, for Apple silicon and Intel | System WKWebView |
| Windows 10/11 x64 | One per-user NSIS `-setup.exe` per app | Microsoft Edge WebView2; the installer downloads its bootstrapper if needed |

Published macOS apps and DMGs are Developer ID signed, notarized by Apple, and
stapled. Gatekeeper acceptance and the app inside each mounted DMG are verified
before publication. Windows packages have no Authenticode signature and may
show an unidentified-publisher or SmartScreen warning.

## Platform support

Both apps provide local text editing, opening and saving, encoding controls,
recent files, conflict protection, and draft recovery. 7TXT also provides
Markdown preview, PDF/image viewing, and a lightweight file browser. Windows
uses known user folders and the Recycle Bin. Undo history in 7TXT is capped at
100 versions, and large-file input defers statistics, outline, and preview work.

The following optional features remain macOS-only in this release:

- Ask AI through the Codex companion. Windows companion discovery and process
  cancellation have not been validated, so Windows does not launch it.
- Native HTML/Markdown conversion to PNG/PDF through the bundled WebKit bridge.
  HTML export remains available on Windows.
- Yedit's fixed Bash project task scripts. Declarative allowlisted tasks can
  use installed native executables. No WSL or shell is installed automatically.
- Yedit's Reveal in Finder action.

Yedit's TeX, MetaFont, and other external-tool workflows require the corresponding
tools on PATH; they are not bundled. Windows support does not add compilers or
language servers to the offline language editing modes. Some help text and
shortcut hints retain macOS symbols; native menus use Ctrl on Windows, and
Yedit's configurable command shortcuts default to Ctrl there.

## Reproducing packages

Use Node 24 or newer, Rust 1.85 or newer, and the platform prerequisites documented by
[Tauri](https://v2.tauri.app/start/prerequisites/). Install both lockfiles:

```sh
npm ci
npm --prefix 7txt ci
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path 7txt/src-tauri/Cargo.toml
```

On Windows, run `npm run package:windows` and
`npm --prefix 7txt run package:windows`. Platform-specific Tauri configurations
select NSIS and per-user installation without changing macOS settings.

The update checker reads the public `gokcol/Editor` release list. Keep each
published app's own artifact names (`7TXT_<version>_universal.dmg`,
`Yedit_<version>_universal.dmg`, and `<app>_<version>_x64-setup.exe`) and uploaded
asset URLs consistent with the release tag. A release without a compatible asset
for an app is not offered to that app. Store-signed MSIX installations use
Microsoft's update service and are never offered GitHub installers. Development
or sideloaded packages link to their Store product without claiming a successful
Store check. The checker only discovers updates; it does not install them.

For a Mac App Store build, enable the Cargo feature `mac-app-store` in the
target editor (Tauri build option `--features mac-app-store`). This selects Apple
even before an App Store receipt exists. A receipt also selects Apple. Set
`SEVENTXT_MAC_APP_STORE_ID` for 7TXT or `YEDIT_MAC_APP_STORE_ID` for Yedit to
the verified numeric ID **only when the listing is public**. Until then the
Store build hides its listing and rating actions. Direct downloads ignore these
variables. Apple builds never perform independent release checks.

Before a release, update the current highlights and move the previous highlights
into history in `7txt/src/information.ts` or `src/information.ts`. Check the
versions in the product’s package, Tauri and Cargo manifests and the MSIX record
in `packaging/windows/msix/products.json`. Review `PRIVACY.md`, which is bundled
in both editors. To check the two interfaces locally after building the web
targets, run `node scripts/information.browser.mjs --engine webkit` and repeat
with `--engine chromium`. Use `--playwright-module <path-to-index.mjs>` for a
separate local Playwright installation. The tests simulate distribution
channels, use unsaved drafts and never request live updates.

On macOS, `npm run package:mac` and `npm --prefix 7txt run package:mac` use the
configured Developer ID identity. The GitHub **Release builds** workflow overrides
that identity with `-` and builds a universal binary using both Apple targets.

Before publishing macOS packages, extract the app from each CI disk image into a
staging folder, then run the following on the maintainer's Mac with the existing
Developer ID certificate and notarytool Keychain profile:

```sh
sh scripts/notarize-macos.sh /absolute/staging/7TXT.app release/notarized IDENTITY PROFILE
sh scripts/notarize-macos.sh /absolute/staging/Yedit.app release/notarized IDENTITY PROFILE
```

The script signs the app with hardened runtime and a secure timestamp, submits
it to Apple, staples its ticket, creates/signs/notarizes/staples the DMG, then
mounts the image to verify the embedded app and Gatekeeper acceptance. Receipts,
verification reports, and per-image checksums accompany the output. Only these
final notarized disk images are published; CI disk images are build inputs.

The workflow runs shared and native tests on both systems, verifies both macOS
architectures and app signatures, and tests the actual Windows Tauri/WebView2
installed executables with synthetic files: external file open, Unicode editing and save,
draft checkpointing, and recovery after restart. Browser automation connects
through WebView2 machine policy settings scoped to the CI apps; no test
bridge or debugging port is compiled into production configuration.

Windows installers are installed silently in the disposable runner before these
checks. To recheck existing installers without recompiling, dispatch the workflow
with `verify_run` set to the run ID that produced the `editors-Windows` artifact.

Build artifacts include Windows smoke reports/screenshots. Publication is a
separate step after both platform jobs succeed. Release assets include SHA-256
checksums for all installers.
