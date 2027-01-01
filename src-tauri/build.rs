fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/macos_insert.m");
        println!("cargo:rustc-link-lib=framework=ApplicationServices");
        println!("cargo:rustc-link-lib=framework=AppKit");
        cc::Build::new()
            .flag("-fobjc-arc")
            .file("src/macos_insert.m")
            .compile("macos_insert");
    }
    tauri_build::build()
}
