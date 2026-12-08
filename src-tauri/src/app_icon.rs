//! Runtime Dock icon. The bundle's own icon stays as is (the app in /Applications
//! is often root-owned), so the chosen logo is applied on every launch instead.

/// Sets the Dock icon from PNG bytes; `None` goes back to the bundle icon.
/// Must run on the main thread.
#[cfg(target_os = "macos")]
pub fn set_dock_icon(png: Option<&[u8]>) -> Result<(), String> {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::NSData;

    let mtm = MainThreadMarker::new().ok_or("dock icon must be set on the main thread")?;
    let app = NSApplication::sharedApplication(mtm);
    let image = match png {
        None => None,
        Some(bytes) => {
            let data = NSData::with_bytes(bytes);
            Some(NSImage::initWithData(NSImage::alloc(), &data).ok_or("not a readable image")?)
        }
    };
    // SAFETY: called on the main thread (checked above) with a valid NSImage or nil
    unsafe { app.setApplicationIconImage(image.as_deref()) };
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn set_dock_icon(_png: Option<&[u8]>) -> Result<(), String> {
    Ok(())
}
