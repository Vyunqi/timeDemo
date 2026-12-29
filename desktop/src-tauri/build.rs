fn main() {
    // 前端 staging 由 desktop/scripts/prepare-assets.mjs 生成；目录会被重建，确保其变化触发重编译
    println!("cargo:rerun-if-changed=../.dist");
    println!("cargo:rerun-if-changed=../pet-overlay.html");
    println!("cargo:rerun-if-changed=../pet-overlay.css");
    println!("cargo:rerun-if-changed=../pet-overlay.js");
    println!("cargo:rerun-if-changed=../shared/contract.js");
    println!("cargo:rerun-if-changed=../shared/dpi-canvas.js");
    println!("cargo:rerun-if-changed=../shared/pet-backgrounds.js");
    println!("cargo:rerun-if-changed=../shared/pet-scene-ai.js");
    println!("cargo:rerun-if-changed=../shared/host-adapter.js");
    tauri_build::build();
}
