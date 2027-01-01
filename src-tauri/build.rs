fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/macos_fn.m");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        cc::Build::new()
            .flag("-fobjc-arc")
            .file("src/macos_fn.m")
            .compile("macos_fn");
    }
    tauri_build::build()
}
