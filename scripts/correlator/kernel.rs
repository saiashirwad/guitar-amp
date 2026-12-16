//! Variable-overlap normalized square difference for SoloTracker.
//! build.sh generates the embedded module. No imports, allocator or memory growth.
#![no_std]
use core::arch::wasm32::*;

static mut WAVE: [f64; 2048] = [0.; 2048];
static mut SCORE: [f64; 1024] = [0.; 1024];

#[panic_handler]
fn abort(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn wave() -> *mut f64 {
    (&raw mut WAVE).cast()
}

#[no_mangle]
pub extern "C" fn score() -> *mut f64 {
    (&raw mut SCORE).cast()
}

// Each lane accumulates a separate lag, in exactly the same order as the
// JavaScript loop. Share one broadcast sample across several pairs of lags.
#[inline(always)]
unsafe fn group<const PAIRS: usize>(lag: usize, last: usize, overlap: usize) {
    let input = wave();
    let output = score();
    let mut product = [f64x2_splat(0.); PAIRS];
    let mut energy = [f64x2_splat(0.); PAIRS];
    let n = lag.max(overlap);
    for i in 0..n {
        let x = f64x2_splat(*input.add(i));
        let xx = f64x2_mul(x, x);
        for pair in 0..PAIRS {
            let y = v128_load(input.add(i + lag + 2 * pair).cast());
            product[pair] = f64x2_add(product[pair], f64x2_mul(x, y));
            energy[pair] = f64x2_add(energy[pair], f64x2_add(xx, f64x2_mul(y, y)));
        }
    }
    // Later lags can have slightly longer windows. Finish their tails in
    // scalar order, including the case where this group crosses overlap.
    for pair in 0..PAIRS {
        let dot = [
            f64x2_extract_lane::<0>(product[pair]),
            f64x2_extract_lane::<1>(product[pair]),
        ];
        let norm = [
            f64x2_extract_lane::<0>(energy[pair]),
            f64x2_extract_lane::<1>(energy[pair]),
        ];
        for lane in 0..2 {
            let delay = lag + 2 * pair + lane;
            if delay > last {
                return;
            }
            let mut sum = dot[lane];
            let mut power = norm[lane];
            for i in n..delay {
                let x = *input.add(i);
                let y = *input.add(i + delay);
                sum += x * y;
                power += x * x + y * y;
            }
            *output.add(delay) = 2. * sum / (power + 1e-12);
        }
    }
}

#[no_mangle]
pub extern "C" fn evaluate(first: usize, last: usize, overlap: usize) {
    if first > last || last >= 1024 || overlap > 1024 {
        return;
    }
    // Every delay and length is <= 1024, so both slices fit in WAVE.
    // An odd last lag may read one extra lane but never writes it.
    unsafe {
        let mut lag = first;
        while lag + 7 <= last {
            group::<4>(lag, last, overlap);
            lag += 8;
        }
        while lag <= last {
            group::<1>(lag, last, overlap);
            lag += 2;
        }
    }
}
