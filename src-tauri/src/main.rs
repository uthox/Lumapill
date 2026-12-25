// no console window behind the island in release builds
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    dynamic_island_lib::run()
}
