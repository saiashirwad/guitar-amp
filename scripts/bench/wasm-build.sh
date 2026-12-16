#!/bin/sh
# Tested with rustc 1.93.1. Install the target once:
# rustup target add wasm32-unknown-unknown
set -eu
cd "$(dirname "$0")"
build() {
    rustc wasm.rs --target wasm32-unknown-unknown --edition 2021 \
        --crate-type cdylib -C opt-level=3 -C panic=abort -C strip=symbols \
        -C link-arg=-zstack-size=16384 -C target-feature="$1" -o "$2"
}
build -simd128 wasm-scalar.wasm
build +simd128 wasm-simd.wasm
