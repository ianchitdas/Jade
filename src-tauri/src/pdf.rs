use crate::{vault::linked, Result};
use std::{fs, path::Path, sync::mpsc, time::Duration};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use webview2_com::{Microsoft::Web::WebView2::Win32::ICoreWebView2_7, PrintToPdfCompletedHandler};
use windows_core::{Interface, HSTRING};

/// The webview can request a suggested name, never a destination path.
pub fn export(app: &AppHandle, source: &Path) -> Result<bool> {
    let name = source.with_extension("pdf");
    let Some(choice) = app
        .dialog()
        .file()
        .set_title("Export note as PDF")
        .add_filter("PDF document", &["pdf"])
        .set_file_name(name.file_name().ok_or("Missing name")?.to_string_lossy())
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let dest = choice.into_path()?;
    if !dest
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
    {
        return Err("Choose a filename ending in .pdf".into());
    }
    if fs::symlink_metadata(&dest).is_ok_and(|m| linked(&m) || !m.is_file()) {
        return Err("Choose a regular PDF file".into());
    }

    // Don't replace a previous export until WebView2 finishes successfully.
    let temp = tempfile::Builder::new()
        .prefix(".jade-pdf-")
        .suffix(".pdf")
        .tempfile_in(dest.parent().ok_or("Missing destination folder")?)?
        .into_temp_path();
    let path = HSTRING::from(temp.as_os_str());
    let (send, recv) = mpsc::channel();
    app.get_webview_window("main")
        .ok_or("Window closed")?
        .with_webview(move |webview| {
            let done = send.clone();
            let handler = PrintToPdfCompletedHandler::create(Box::new(move |status, success| {
                let _ = done.send(status.map(|_| success));
                Ok(())
            }));
            // SAFETY: with_webview runs on the UI apartment. The COM call copies
            // the path and holds a reference to the completion handler.
            let started = unsafe {
                webview
                    .controller()
                    .CoreWebView2()
                    .and_then(|core| core.cast::<ICoreWebView2_7>())
                    .and_then(|printer| printer.PrintToPdf(&path, None, &handler))
            };
            if let Err(e) = started {
                let _ = send.send(Err(e));
            }
        })?;
    // The dispatcher runs on a blocking worker; the UI thread stays free.
    if !recv.recv_timeout(Duration::from_secs(120))?? || temp.metadata()?.len() == 0 {
        return Err("WebView2 could not generate the PDF".into());
    }
    temp.persist(dest)?;
    Ok(true)
}
