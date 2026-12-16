//! Standalone f32 correlation microbenchmark. Compile via wasm-build.sh.
//! Each module has one instance-local input and output; the JS caller owns
//! the input until evaluate() and may read output until its next call.
#![no_std]

#[cfg(target_feature = "simd128")]
use core::arch::wasm32::*;

const FRAME: usize = 2048;
const FIRST: usize = 30;
const LAST: usize = 600;

static mut INPUT: [f32; FRAME] = [0.; FRAME];
static mut OUTPUT: [f32; LAST - FIRST + 1] = [0.; LAST - FIRST + 1];

#[panic_handler]
fn abort(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn input() -> *mut f32 {
    (&raw mut INPUT).cast()
}

#[no_mangle]
pub extern "C" fn output() -> *mut f32 {
    (&raw mut OUTPUT).cast()
}

#[cfg(target_feature = "simd128")]
#[inline(always)]
fn horizontal_sum(v: v128) -> f32 {
    let pair = f32x4_add(v, i32x4_shuffle::<2, 3, 0, 1>(v, v));
    f32x4_extract_lane::<0>(pair) + f32x4_extract_lane::<1>(pair)
}

// SAFETY: lag + length is at most 1200. Both spans fit in the 2048-sample
// input, and vector loads only cover complete groups of four. Unaligned
// v128 loads are supported by WebAssembly.
#[inline(always)]
unsafe fn correlate(end: *const f32, lag: usize) -> f32 {
    let length = lag.max(144);
    let mut i = 0;
    #[cfg(target_feature = "simd128")]
    let (mut product, mut energy) = {
        let mut dot = f32x4_splat(0.);
        let mut norm = f32x4_splat(0.);
        while i + 4 <= length {
            i += 4;
            let x = v128_load(end.sub(i).cast());
            let y = v128_load(end.sub(i + lag).cast());
            dot = f32x4_add(dot, f32x4_mul(x, y));
            norm = f32x4_add(norm, f32x4_add(f32x4_mul(x, x), f32x4_mul(y, y)));
        }
        (horizontal_sum(dot), horizontal_sum(norm))
    };
    #[cfg(not(target_feature = "simd128"))]
    let (mut product, mut energy) = (0., 0.);

    // This is the entire scalar kernel or up to three trailing SIMD samples.
    while i < length {
        i += 1;
        let x = *end.sub(i);
        let y = *end.sub(i + lag);
        product += x * y;
        energy += x * x + y * y;
    }
    2. * product / (energy + 1e-12)
}

#[no_mangle]
pub extern "C" fn evaluate() {
    unsafe {
        let end = input().add(FRAME);
        for lag in FIRST..=LAST {
            *output().add(lag - FIRST) = correlate(end, lag);
        }
    }
}
