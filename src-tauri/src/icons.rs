//! A running program's own icon as a PNG data URL, so the island shows the real thing
//! without shipping anybody's logo.

use base64::{engine::general_purpose::STANDARD, Engine};
use windows::Win32::{
    Graphics::Gdi::{
        DeleteObject, GetDC, GetDIBits, ReleaseDC, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    },
    UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, PrivateExtractIconsW, HICON, ICONINFO},
};

const SIZE: i32 = 64;

pub fn exe_icon(path: &str) -> Option<String> {
    let mut wide = [0u16; 260];
    let encoded: Vec<u16> = path.encode_utf16().collect();
    if encoded.len() >= wide.len() {
        return None;
    }
    wide[..encoded.len()].copy_from_slice(&encoded);

    let mut icons = [HICON::default()];
    let found = unsafe { PrivateExtractIconsW(&wide, 0, SIZE, SIZE, Some(&mut icons), None, 0) };
    if found == 0 || found == u32::MAX || icons[0].is_invalid() {
        return None;
    }
    let pixels = unsafe { icon_pixels(icons[0]) };
    unsafe {
        let _ = DestroyIcon(icons[0]);
    }
    let rgba = pixels?;

    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, SIZE as u32, SIZE as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.write_header().ok()?.write_image_data(&rgba).ok()?;
    }
    Some(format!("data:image/png;base64,{}", STANDARD.encode(png_bytes)))
}

unsafe fn icon_pixels(icon: HICON) -> Option<Vec<u8>> {
    let mut info = ICONINFO::default();
    unsafe { GetIconInfo(icon, &mut info).ok()? };

    let mut header = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: SIZE,
            biHeight: -SIZE, // top-down
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut bgra = vec![0u8; (SIZE * SIZE * 4) as usize];
    let lines = unsafe {
        let dc = GetDC(None);
        let lines = GetDIBits(
            dc,
            info.hbmColor,
            0,
            SIZE as u32,
            Some(bgra.as_mut_ptr().cast()),
            &mut header,
            DIB_RGB_COLORS,
        );
        ReleaseDC(None, dc);
        let _ = DeleteObject(info.hbmColor.into());
        let _ = DeleteObject(info.hbmMask.into());
        lines
    };
    if lines == 0 {
        return None;
    }
    let opaque_missing = bgra.chunks_exact(4).all(|p| p[3] == 0);
    for p in bgra.chunks_exact_mut(4) {
        p.swap(0, 2);
        // very old icons carry no alpha channel
        if opaque_missing && (p[0] | p[1] | p[2]) != 0 {
            p[3] = 255;
        }
    }
    Some(bgra)
}
