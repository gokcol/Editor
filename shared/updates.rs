//! Release discovery only. No document access, installer download or installation.
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Manager, State, WebviewWindow};

#[cfg(target_os = "windows")]
#[path = "updates_windows.rs"]
mod windows;

#[path = "information_menu.rs"]
pub(crate) mod menu;

#[cfg(target_os = "macos")]
fn mac_store_build() -> bool {
    cfg!(feature = "mac-app-store")
        || std::env::current_exe()
            .ok()
            .and_then(|exe| {
                exe.parent()?
                    .parent()
                    .map(|contents| contents.join("_MASReceipt/receipt"))
            })
            .is_some_and(|receipt| receipt.is_file())
}

const REPOSITORY: &str = "https://github.com/gokcol/Editor";
const RELEASES: &str = "https://github.com/gokcol/Editor/releases";
const API: &str = "https://api.github.com/repos/gokcol/Editor/releases?per_page=100";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Product {
    SevenTxt,
    Yedit,
}
impl Product {
    fn from_app(app: &AppHandle) -> Result<Self, String> {
        Self::from_identifier(&app.config().identifier)
    }
    fn from_identifier(identifier: &str) -> Result<Self, String> {
        match identifier {
            "com.gokcol.7txt" => Ok(Self::SevenTxt),
            "com.yedit.desktop" => Ok(Self::Yedit),
            _ => Err("This application has no configured update channel.".into()),
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::SevenTxt => "7TXT",
            Self::Yedit => "Yedit",
        }
    }
    fn store_id(self) -> &'static str {
        match self {
            Self::SevenTxt => "9PB1F4G8F3WH",
            Self::Yedit => "9P3QNM6NK8L4",
        }
    }
    fn store_url(self) -> String {
        format!("https://apps.microsoft.com/detail/{}", self.store_id())
    }
    fn apple_url(self) -> Option<String> {
        let id = match self {
            Self::SevenTxt => option_env!("SEVENTXT_MAC_APP_STORE_ID"),
            Self::Yedit => option_env!("YEDIT_MAC_APP_STORE_ID"),
        }?;
        apple_listing(id)
    }
    fn releases(self, channel: Channel) -> Option<String> {
        match channel {
            Channel::Github => Some(RELEASES.into()),
            Channel::Store | Channel::Sideloaded => Some(self.store_url()),
            Channel::MacStore => self.apple_url(),
            Channel::Unsupported => None,
        }
    }
    fn feedback(self, channel: Channel) -> Option<(&'static str, String)> {
        match channel {
            Channel::Github => Some(("Star on GitHub", REPOSITORY.into())),
            Channel::Store => Some((
                "Rate on Microsoft Store",
                format!("ms-windows-store://review/?ProductId={}", self.store_id()),
            )),
            Channel::MacStore => Some((
                "Rate on the Mac App Store",
                format!("{}?action=write-review", self.apple_url()?),
            )),
            _ => None,
        }
    }
    #[cfg(any(target_os = "windows", test))]
    fn store_identity(self) -> &'static str {
        match self {
            Self::SevenTxt => "OrhanGkl.7TXT",
            Self::Yedit => "OrhanGkl.Yedit",
        }
    }
}

fn apple_listing(id: &str) -> Option<String> {
    (!id.is_empty() && !id.starts_with('0') && id.bytes().all(|b| b.is_ascii_digit()))
        .then(|| format!("https://apps.apple.com/app/id{id}"))
}

#[cfg(any(target_os = "windows", test))]
const STORE_PUBLISHER: &str = "CN=A9F0208B-CC43-472D-AE82-9FE4556DC935";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AboutInfo {
    platform: &'static str,
    arch: &'static str,
    review_label: Option<&'static str>,
}

#[tauri::command]
pub async fn app_support_info(app: AppHandle) -> Result<AboutInfo, String> {
    let product = Product::from_app(&app)?;
    Ok(AboutInfo {
        platform: match std::env::consts::OS {
            "macos" => "macOS",
            "windows" => "Windows",
            other => other,
        },
        arch: std::env::consts::ARCH,
        review_label: product
            .feedback(updates_info(app).await?.channel)
            .map(|(label, _)| label),
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SupportDestination {
    Support,
    Feedback,
}

#[tauri::command]
pub async fn app_support_open(
    app: AppHandle,
    destination: SupportDestination,
) -> Result<(), String> {
    let product = Product::from_app(&app)?;
    let (url, fallback) = match destination {
        SupportDestination::Support => ("mailto:orhan.gokcol@hotmail.com".to_owned(), None),
        SupportDestination::Feedback => {
            let info = updates_info(app).await?;
            let (_, url) = product
                .feedback(info.channel)
                .ok_or("Feedback is unavailable for this edition.")?;
            let fallback = if matches!(info.channel, Channel::Store | Channel::MacStore) {
                info.releases_url
            } else {
                None
            };
            (url, fallback)
        }
    };
    if tauri_plugin_opener::open_url(url, None::<&str>).is_ok() {
        return Ok(());
    }
    if let Some(url) = fallback {
        return tauri_plugin_opener::open_url(url, None::<&str>)
            .map_err(|_| "Could not open the Store listing.".to_owned());
    }
    Err("Could not open the link.".into())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub enum Channel {
    Github,
    Store,
    MacStore,
    Sideloaded,
    Unsupported,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    app_name: String,
    installed_version: String,
    channel: Channel,
    releases_url: Option<String>,
    build: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Available {
    pub(super) id: String,
    version: Option<String>,
    title: String,
    notes: String,
    pub(super) url: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateReport {
    info: UpdateInfo,
    available: Option<Available>,
}

#[derive(Default)]
pub struct UpdateService {
    running: Arc<AtomicBool>,
    report: Mutex<Option<UpdateReport>>,
}

struct CheckGuard(Arc<AtomicBool>);
impl Drop for CheckGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
struct Version([u32; 4]);
impl Version {
    fn parse(value: &str) -> Option<Self> {
        let parts = value
            .strip_prefix('v')
            .unwrap_or(value)
            .split('.')
            .collect::<Vec<_>>();
        if !(3..=4).contains(&parts.len()) {
            return None;
        }
        let mut version = [0; 4];
        for (index, part) in parts.iter().enumerate() {
            if part.is_empty()
                || !part.bytes().all(|b| b.is_ascii_digit())
                || (part.len() > 1 && part.starts_with('0'))
            {
                return None;
            }
            version[index] = part.parse().ok()?;
        }
        Some(Self(version))
    }
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    published_at: Option<String>,
    body: Option<String>,
    #[serde(default)]
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
    size: u64,
    state: String,
}

fn filenames(product: Product, version: &str, platform: &str, architecture: &str) -> Vec<String> {
    let app = product.name();
    match (platform, architecture) {
        ("macos", "aarch64") => vec![
            format!("{app}_{version}_universal.dmg"),
            format!("{app}_{version}_aarch64.dmg"),
            format!("{app}_{version}_arm64.dmg"),
        ],
        ("macos", "x86_64") => vec![
            format!("{app}_{version}_universal.dmg"),
            format!("{app}_{version}_x64.dmg"),
            format!("{app}_{version}_x86_64.dmg"),
        ],
        ("windows", "x86_64") => vec![format!("{app}_{version}_x64-setup.exe")],
        ("windows", "aarch64") => vec![
            format!("{app}_{version}_arm64-setup.exe"),
            format!("{app}_{version}_aarch64-setup.exe"),
        ],
        _ => vec![],
    }
}

fn github_report(
    json: &str,
    product: Product,
    installed: &str,
    platform: &str,
    architecture: &str,
) -> Result<Option<Available>, String> {
    let current = Version::parse(installed).ok_or("This build has an unrecognized version.")?;
    let releases: Vec<Release> = serde_json::from_str(json)
        .map_err(|_| "GitHub returned an unreadable release list. Try again later.")?;
    // The repository also contains single-product releases. A newer release for
    // this product with a missing or unusable package must not look current.
    let prefix = format!("{}_", product.name());
    let (version, release) = releases
        .into_iter()
        .filter(|r| !r.draft && !r.prerelease && r.published_at.is_some())
        .filter(|r| {
            r.assets.iter().any(|a| a.name.starts_with(&prefix))
                || !r
                    .assets
                    .iter()
                    .any(|a| a.name.starts_with("7TXT_") || a.name.starts_with("Yedit_"))
        })
        .filter_map(|r| Some((Version::parse(&r.tag_name)?, r)))
        .max_by(|a, b| a.0.cmp(&b.0))
        .ok_or(
            "No stable release was found for this app. Open the release page to check manually.",
        )?;
    let number = release.tag_name.trim_start_matches('v');
    let asset = filenames(product, number, platform, architecture).into_iter().find_map(|name| {
        let url = format!("{RELEASES}/download/{}/{name}", release.tag_name);
        release.assets.iter().find(|a| a.name == name && a.state == "uploaded" && a.size > 0 && a.browser_download_url == url)
    }).ok_or("This release has no verified download for your platform. Open the release page to check manually.")?;
    Ok((version > current).then(|| Available {
        id: release.tag_name.clone(),
        version: Some(number.to_owned()),
        title: format!("{} {} is available", product.name(), number),
        notes: release
            .body
            .as_deref()
            .unwrap_or("See the release page for details.")
            .chars()
            .take(12_000)
            .collect(),
        url: asset.browser_download_url.clone(),
    }))
}

fn github_check(product: Product, installed: &str) -> Result<Option<Available>, String> {
    let agent = ureq::Agent::new_with_config(
        ureq::Agent::config_builder()
            .https_only(true)
            .max_redirects(0)
            .timeout_global(Some(std::time::Duration::from_secs(20)))
            .build(),
    );
    let mut response = match agent
        .get(API)
        .header(
            "User-Agent",
            &format!("{}-update-check/{installed}", product.name()),
        )
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .call()
    {
        Ok(response) => response,
        Err(ureq::Error::StatusCode(403 | 429)) => {
            return Err(
                "GitHub is limiting update checks. Try again later or open the release page."
                    .into(),
            )
        }
        Err(_) => return Err("Couldn't reach GitHub. Check your connection and try again.".into()),
    };
    let json = response
        .body_mut()
        .with_config()
        .limit(2 * 1024 * 1024)
        .read_to_string()
        .map_err(|_| "Couldn't read the GitHub release list. Try again later.")?;
    github_report(
        &json,
        product,
        installed,
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
}

fn info(app: &AppHandle, product: Product) -> Result<UpdateInfo, String> {
    #[cfg(target_os = "windows")]
    let (channel, installed_version) =
        windows::installation(product, &app.package_info().version.to_string())?;
    #[cfg(target_os = "macos")]
    let channel = if mac_store_build() {
        Channel::MacStore
    } else {
        Channel::Github
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let channel = Channel::Unsupported;
    #[cfg(not(target_os = "windows"))]
    let installed_version = app.package_info().version.to_string();
    #[cfg(target_os = "macos")]
    let build = app
        .config()
        .bundle
        .macos
        .bundle_version
        .as_deref()
        .and_then(|n| n.parse().ok());
    #[cfg(not(target_os = "macos"))]
    let build = installed_version
        .split('.')
        .nth(3)
        .and_then(|n| n.parse().ok())
        .filter(|n| *n != 0);
    Ok(UpdateInfo {
        app_name: product.name().into(),
        installed_version,
        build,
        channel,
        releases_url: product.releases(channel),
    })
}

#[tauri::command]
pub async fn updates_info(app: AppHandle) -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(move || info(&app, Product::from_app(&app)?))
        .await
        .map_err(|_| "Could not read update information.")?
}

#[tauri::command]
pub async fn updates_check(
    app: AppHandle,
    window: WebviewWindow,
    service: State<'_, UpdateService>,
) -> Result<UpdateReport, String> {
    if service
        .running
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("An update check is already running.".into());
    }
    let guard = CheckGuard(service.running.clone());
    // Clear an old download action when a new check starts or fails.
    *service
        .report
        .lock()
        .map_err(|_| "Update information is unavailable.")? = None;
    #[cfg(target_os = "windows")]
    let parent = window.hwnd().ok().map(|h| h.0 as isize);
    #[cfg(not(target_os = "windows"))]
    let parent: Option<isize> = {
        let _ = window;
        None
    };
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let product = Product::from_app(&app)?;
        let info = info(&app, product)?;
        let available = match info.channel {
            Channel::Github => {
                let version = match info.build {
                    Some(n) => format!("{}.{n}", info.installed_version),
                    None => info.installed_version.clone(),
                };
                github_check(product, &version)?
            },
            Channel::MacStore => return Err("Updates are managed by the Mac App Store.".into()),
            #[cfg(target_os = "windows")]
            Channel::Store => windows::check(product, parent)?,
            Channel::Sideloaded => return Err("This package wasn't signed by Microsoft Store. Open the Store to install its supported edition.".into()),
            _ => { let _ = parent; return Err("Update checks are available in the macOS and Windows desktop editions.".into()); }
        };
        let report = UpdateReport { info, available };
        *app.state::<UpdateService>().report.lock().map_err(|_| "Update information is unavailable.")? = Some(report.clone());
        Ok(report)
    }).await.map_err(|_| "The update check stopped. Try again.")?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Destination {
    Releases,
    Download,
}

#[tauri::command]
pub async fn updates_open(app: AppHandle, destination: Destination) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let product = Product::from_app(&app)?;
        let url = match destination {
            Destination::Releases => info(&app, product)?
                .releases_url
                .ok_or("No listing is available for this edition.")?,
            Destination::Download => app
                .state::<UpdateService>()
                .report
                .lock()
                .map_err(|_| "Update information is unavailable.")?
                .as_ref()
                .and_then(|r| r.available.as_ref())
                .map(|a| a.url.clone())
                .ok_or("Check for updates before opening a download.")?,
        };
        // Only this backend's fixed channel or previously validated release asset is opened.
        tauri_plugin_opener::open_url(url, None::<&str>)
            .map_err(|_| "Could not open the update page in your browser.".to_owned())
    })
    .await
    .map_err(|_| "Could not open the update page.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str, product: Product, platform: &str, arch: &str) -> serde_json::Value {
        let name = filenames(product, tag.trim_start_matches('v'), platform, arch)[0].clone();
        serde_json::json!({"tag_name":tag,"draft":false,"prerelease":false,"published_at":"2026-11-21T00:00:00Z","body":"Release notes", "assets":[{"name":name,"state":"uploaded","size":100,"browser_download_url":format!("{RELEASES}/download/{tag}/{name}")}]})
    }
    fn evaluate(
        releases: &[serde_json::Value],
        product: Product,
        current: &str,
        os: &str,
        arch: &str,
    ) -> Result<Option<Available>, String> {
        github_report(
            &serde_json::to_string(releases).unwrap(),
            product,
            current,
            os,
            arch,
        )
    }
    #[test]
    fn channels_match_each_shipping_manifest() {
        let packages: serde_json::Value =
            serde_json::from_str(include_str!("../packaging/windows/msix/products.json")).unwrap();
        for (product, config, package) in [
            (
                Product::SevenTxt,
                include_str!("../7txt/src-tauri/tauri.conf.json"),
                include_str!("../7txt/package.json"),
            ),
            (
                Product::Yedit,
                include_str!("../src-tauri/tauri.conf.json"),
                include_str!("../package.json"),
            ),
        ] {
            let config: serde_json::Value = serde_json::from_str(config).unwrap();
            let package: serde_json::Value = serde_json::from_str(package).unwrap();
            assert_eq!(
                Product::from_identifier(config["identifier"].as_str().unwrap()),
                Ok(product)
            );
            assert_eq!(config["productName"], product.name());
            assert_eq!(config["version"], package["version"]);
            let msix = &packages[product.name()];
            assert_eq!(
                msix["packageVersion"],
                format!("{}.0", config["version"].as_str().unwrap())
            );
            assert_eq!(msix["identityName"], product.store_identity());
            assert_eq!(msix["publisher"], STORE_PUBLISHER);
            let id = msix["storeId"].as_str().unwrap();
            assert_eq!(product.store_id(), id);
            assert_eq!(
                product.releases(Channel::Store),
                Some(format!("https://apps.microsoft.com/detail/{id}"))
            );
            assert_eq!(
                product.feedback(Channel::Store),
                Some((
                    "Rate on Microsoft Store",
                    format!("ms-windows-store://review/?ProductId={id}")
                ))
            );
            assert_eq!(
                product.feedback(Channel::Github),
                Some(("Star on GitHub", "https://github.com/gokcol/Editor".into()))
            );
            assert_eq!(
                product.releases(Channel::Github),
                Some(format!("{REPOSITORY}/releases"))
            );
            assert_eq!(
                product.releases(Channel::Sideloaded),
                product.releases(Channel::Store)
            );
            assert_eq!(product.feedback(Channel::Sideloaded), None);
            assert_eq!(product.feedback(Channel::Unsupported), None);
            assert_eq!(product.releases(Channel::MacStore), product.apple_url());
            assert_eq!(
                product.feedback(Channel::MacStore),
                product.apple_url().map(|url| (
                    "Rate on the Mac App Store",
                    format!("{url}?action=write-review")
                ))
            );
        }
        assert!(Product::from_identifier("unknown").is_err());
        for invalid in ["", "0", "0123", "123?x", "123/abc", "9PB1F4G8F3WH"] {
            assert!(apple_listing(invalid).is_none());
        }
        assert_eq!(
            apple_listing("123"),
            Some("https://apps.apple.com/app/id123".into())
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn mac_distribution_feature_controls_test_executable() {
        assert_eq!(mac_store_build(), cfg!(feature = "mac-app-store"));
    }

    #[test]
    fn verifies_the_newest_app_release_including_numeric_build() {
        for product in [Product::SevenTxt, Product::Yedit] {
            let other = if product == Product::SevenTxt {
                Product::Yedit
            } else {
                Product::SevenTxt
            };
            let installed = release("v1.0.6", product, "macos", "aarch64");
            let mut latest = release("v1.0.6.10", product, "macos", "aarch64");
            let separate = release("v2.0.0", other, "macos", "aarch64");
            let check = |r| {
                evaluate(
                    &[installed.clone(), r, separate.clone()],
                    product,
                    "1.0.6.9",
                    "macos",
                    "aarch64",
                )
            };
            assert_eq!(
                check(latest.clone()).unwrap().unwrap().version.unwrap(),
                "1.0.6.10"
            );
            latest["assets"][0]["state"] = "new".into();
            assert!(check(latest.clone()).is_err());
            latest["assets"] = serde_json::json!([]);
            assert!(check(latest).is_err());
            assert!(check(release("v1.0.7", product, "windows", "x86_64")).is_err());
        }
    }

    #[test]
    fn numeric_versions_and_stable_tags() {
        assert!(Version::parse("2.10.0") > Version::parse("v2.9.9"));
        for bad in [
            "1.0",
            "1.0.0-beta",
            "1.0.0/evil",
            "01.0.0",
            "1.0.0+build",
            "999999999999.0.0",
        ] {
            assert!(Version::parse(bad).is_none());
        }
    }
    #[test]
    fn checks_each_app_in_combined_releases_without_downgrades() {
        for product in [Product::SevenTxt, Product::Yedit] {
            let r = release("v1.0.2", product, "macos", "aarch64");
            let current = evaluate(&[r.clone()], product, "1.0.1", "macos", "x86_64")
                .unwrap()
                .unwrap();
            assert_eq!(current.version.as_deref(), Some("1.0.2"));
            assert!(current.url.contains(product.name()));
            assert!(evaluate(&[r.clone()], product, "1.0.2", "macos", "aarch64")
                .unwrap()
                .is_none());
            assert!(evaluate(&[r], product, "1.1.0", "macos", "aarch64")
                .unwrap()
                .is_none());
        }
        let r = release("v2.0.0", Product::Yedit, "windows", "x86_64");
        assert!(evaluate(
            &[r.clone()],
            Product::SevenTxt,
            "1.0.1",
            "windows",
            "x86_64"
        )
        .is_err());
        assert!(evaluate(&[r.clone()], Product::Yedit, "1.0.1", "macos", "aarch64").is_err());
        assert!(evaluate(&[r], Product::Yedit, "1.0.1", "windows", "aarch64").is_err());
    }
    #[test]
    fn skips_unpublished_incompatible_and_untrusted_downloads() {
        let good = release("v1.0.2", Product::SevenTxt, "windows", "x86_64");
        let mut bad = release("v2.0.0", Product::SevenTxt, "windows", "x86_64");
        for (field, value) in [
            ("draft", serde_json::json!(true)),
            ("prerelease", serde_json::json!(true)),
            ("published_at", serde_json::Value::Null),
        ] {
            bad[field] = value;
            assert_eq!(
                evaluate(
                    &[good.clone(), bad.clone()],
                    Product::SevenTxt,
                    "1.0.1",
                    "windows",
                    "x86_64"
                )
                .unwrap()
                .unwrap()
                .version
                .as_deref(),
                Some("1.0.2")
            );
            bad = release("v2.0.0", Product::SevenTxt, "windows", "x86_64");
        }
        for url in [
            "https://evil.example/7TXT.exe",
            "https://github.com/other/Editor/releases/download/v2.0.0/7TXT_2.0.0_x64-setup.exe",
            "https://github.com@gokcol.example/payload.exe",
        ] {
            bad["assets"][0]["browser_download_url"] = url.into();
            assert!(evaluate(
                &[bad.clone()],
                Product::SevenTxt,
                "1.0.1",
                "windows",
                "x86_64"
            )
            .is_err());
        }
        let mut missing = good.clone();
        missing["assets"][0]["size"] = 0.into();
        assert!(evaluate(&[missing], Product::SevenTxt, "1.0.1", "windows", "x86_64").is_err());
        assert!(github_report("not JSON", Product::SevenTxt, "1.0.1", "macos", "aarch64").is_err());
    }
    #[test]
    fn download_order_is_numeric_and_notes_stay_plain_bounded_text() {
        let mut newer = release("v1.10.0", Product::Yedit, "macos", "x86_64");
        newer["body"] = format!("<script>alert(1)</script>{}", "x".repeat(15_000)).into();
        let r = evaluate(
            &[newer, release("v1.9.0", Product::Yedit, "macos", "aarch64")],
            Product::Yedit,
            "1.0.1",
            "macos",
            "aarch64",
        )
        .unwrap()
        .unwrap();
        assert_eq!(r.version.as_deref(), Some("1.10.0"));
        assert!(r.notes.starts_with("<script>"));
        assert_eq!(r.notes.chars().count(), 12_000);
    }
    #[test]
    #[ignore = "Contacts the public GitHub release API; run explicitly with network access"]
    fn live_github_update_checks() {
        for product in [Product::SevenTxt, Product::Yedit] {
            let update = github_check(product, "1.0.0")
                .expect("compatible public release")
                .expect("public release newer than 1.0.0");
            assert!(
                Version::parse(update.version.as_deref().unwrap()).unwrap()
                    > Version::parse("1.0.0").unwrap()
            );
            assert!(update.url.starts_with(RELEASES));
            assert!(update.url.contains(product.name()));
        }
    }
}
