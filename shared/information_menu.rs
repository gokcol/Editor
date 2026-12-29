//! Menu IDs are shared with the two command palettes.
use super::Product;
use tauri::{
    menu::{MenuItemBuilder, Submenu, SubmenuBuilder},
    AppHandle, Runtime,
};

#[derive(Debug, PartialEq)]
enum Item {
    Action(&'static str, String),
    Separator,
}

use Item::{Action, Separator};

fn app_items(product: Product, mac: bool, store: bool, listed: bool) -> Vec<Item> {
    let mut items = Vec::new();
    if mac {
        items.push(Action("about", format!("About {}", product.name())));
        items.push(Action("whats-new", "What’s New".into()));
        if !store {
            items.push(Action("check-updates", "Check for Updates…".into()));
        } else if listed {
            items.push(Action("check-updates", "Open Mac App Store".into()));
        }
        items.push(Separator);
    }
    items.push(Action("settings", "Settings…".into()));
    items.push(Separator);
    items
}

fn help_items(product: Product, mac: bool) -> Vec<Item> {
    // The native menu library treats a single ampersand as a mnemonic.
    let mut items = vec![Action("help-getting-started", "Help && tutorials".into())];
    if !mac {
        items.extend([
            Action("whats-new", "What’s New".into()),
            Action("check-updates", "Check for Updates…".into()),
            Separator,
            Action("about", format!("About {}", product.name())),
            Separator,
        ]);
    }
    items.push(Action("help-shortcuts", "Keyboard Shortcuts".into()));
    items
}

fn build<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    items: Vec<Item>,
    application: bool,
) -> tauri::Result<Submenu<R>> {
    let mut menu = SubmenuBuilder::new(app, title);
    for item in items {
        menu = match item {
            Separator => menu.separator(),
            Action(id, label) => {
                let mut button = MenuItemBuilder::with_id(id, label);
                if id == "settings" {
                    button = button.accelerator("CmdOrCtrl+,");
                }
                menu.item(&button.build(app)?)
            }
        };
    }
    if application {
        #[cfg(target_os = "macos")]
        {
            menu = menu
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator();
        }
        menu = menu.quit();
    }
    menu.build()
}

pub(crate) fn application<R: Runtime>(
    app: &AppHandle<R>,
    product: Product,
) -> tauri::Result<Submenu<R>> {
    #[cfg(target_os = "macos")]
    let store = super::mac_store_build();
    #[cfg(not(target_os = "macos"))]
    let store = false;
    let items = app_items(
        product,
        cfg!(target_os = "macos"),
        store,
        product.apple_url().is_some(),
    );
    build(app, product.name(), items, true)
}

pub(crate) fn help<R: Runtime>(app: &AppHandle<R>, product: Product) -> tauri::Result<Submenu<R>> {
    build(
        app,
        "Help",
        help_items(product, cfg!(target_os = "macos")),
        false,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menus_for_both_platforms_and_store_variants() {
        for product in [Product::SevenTxt, Product::Yedit] {
            let about = || Action("about", format!("About {}", product.name()));
            let notes = || Action("whats-new", "What’s New".into());
            let check = || Action("check-updates", "Check for Updates…".into());
            let settings = || Action("settings", "Settings…".into());
            let guide = || Action("help-getting-started", "Help && tutorials".into());
            let shortcuts = || Action("help-shortcuts", "Keyboard Shortcuts".into());
            assert_eq!(
                app_items(product, true, false, true),
                [about(), notes(), check(), Separator, settings(), Separator]
            );
            assert_eq!(
                app_items(product, true, true, true)[2],
                Action("check-updates", "Open Mac App Store".into())
            );
            assert_eq!(
                app_items(product, true, true, false),
                [about(), notes(), Separator, settings(), Separator]
            );
            assert_eq!(help_items(product, true), [guide(), shortcuts()]);
            assert_eq!(
                app_items(product, false, false, false),
                [settings(), Separator]
            );
            assert_eq!(
                help_items(product, false),
                [
                    guide(),
                    notes(),
                    check(),
                    Separator,
                    about(),
                    Separator,
                    shortcuts()
                ]
            );
        }
    }
}
