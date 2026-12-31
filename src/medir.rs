//! Uso de CPU y RAM para la cabecera. Escribe "libre total ram tempCpu tempGpu":
//! libre y total son contadores acumulados de CPU, y "-" es un dato que el sistema no da.

pub fn escribir() {
    let (libre, total) = cpu().unwrap_or((0, 0));
    let n = |v: Option<u64>| v.map_or("-".into(), |v| v.to_string());
    let (t_cpu, t_gpu) = temperaturas();
    println!("{libre} {total} {} {} {}", n(ram()), n(t_cpu), n(t_gpu));
}

#[cfg(windows)]
mod so {
    #[repr(C)]
    struct Memoria {
        tam: u32,
        uso: u32,
        resto: [u64; 7],
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemTimes(libre: *mut u64, nucleo: *mut u64, usuario: *mut u64) -> i32;
        fn GlobalMemoryStatusEx(m: *mut Memoria) -> i32;
    }
    pub fn cpu() -> Option<(u64, u64)> {
        let (mut l, mut n, mut u) = (0, 0, 0);
        // El tiempo de núcleo ya incluye el libre.
        (unsafe { GetSystemTimes(&mut l, &mut n, &mut u) } != 0).then_some((l, n + u))
    }
    pub fn ram() -> Option<u64> {
        let mut m = Memoria { tam: size_of::<Memoria>() as u32, uso: 0, resto: [0; 7] };
        (unsafe { GlobalMemoryStatusEx(&mut m) } != 0).then_some(m.uso as u64)
    }
    pub fn temperaturas() -> (Option<u64>, Option<u64>) {
        (None, None) // Windows solo las da a programas de administrador
    }
}

#[cfg(target_os = "linux")]
mod so {
    use std::fs;

    pub fn cpu() -> Option<(u64, u64)> {
        let texto = fs::read_to_string("/proc/stat").ok()?;
        let v: Vec<u64> = texto.lines().next()?.split_whitespace().skip(1).take(8).flat_map(str::parse).collect();
        Some((v.get(3)? + v.get(4)?, v.iter().sum()))
    }
    pub fn ram() -> Option<u64> {
        let texto = fs::read_to_string("/proc/meminfo").ok()?;
        let kb = |c: &str| texto.lines().find(|l| l.starts_with(c))?.split_whitespace().nth(1)?.parse::<u64>().ok();
        let total = kb("MemTotal:")?;
        Some(100 * (total - kb("MemAvailable:")?.min(total)) / total)
    }
    pub fn temperaturas() -> (Option<u64>, Option<u64>) {
        let (mut cpu, mut gpu) = (None, None);
        for d in fs::read_dir("/sys/class/hwmon").into_iter().flatten().flatten() {
            let leer = |n: &str| fs::read_to_string(d.path().join(n)).ok();
            let grados = leer("temp1_input").and_then(|t| t.trim().parse::<u64>().ok()).map(|t| t / 1000);
            match leer("name").unwrap_or_default().trim() {
                "coretemp" | "k10temp" | "zenpower" | "cpu_thermal" => cpu = cpu.or(grados),
                "amdgpu" | "nouveau" | "xe" | "i915" => gpu = gpu.or(grados),
                _ => {}
            }
        }
        (cpu, gpu)
    }
}

#[cfg(target_os = "macos")]
mod so {
    extern "C" {
        fn mach_host_self() -> u32;
        fn host_statistics(host: u32, clase: i32, datos: *mut u32, n: *mut u32) -> i32;
        fn host_statistics64(host: u32, clase: i32, datos: *mut u64, n: *mut u32) -> i32;
        fn sysctlbyname(nombre: *const i8, v: *mut u64, n: *mut usize, nuevo: *const u8, m: usize) -> i32;
        fn getpagesize() -> i32;
    }
    pub fn cpu() -> Option<(u64, u64)> {
        let (mut v, mut n) = ([0u32; 4], 4);
        // HOST_CPU_LOAD_INFO: usuario, sistema, libre, nice
        let r = unsafe { host_statistics(mach_host_self(), 3, v.as_mut_ptr(), &mut n) };
        (r == 0).then(|| (v[2] as u64, v.iter().map(|&x| x as u64).sum()))
    }
    pub fn ram() -> Option<u64> {
        let (mut v, mut n) = ([0u64; 32], 38);
        let (mut total, mut tam) = (0u64, 8usize);
        unsafe {
            // HOST_VM_INFO64
            if host_statistics64(mach_host_self(), 4, v.as_mut_ptr(), &mut n) != 0
                || sysctlbyname(c"hw.memsize".as_ptr().cast(), &mut total, &mut tam, std::ptr::null(), 0) != 0
                || total == 0
            {
                return None;
            }
            let campo = |i: usize| (v[i / 2] >> (32 * (i % 2))) as u32 as u64;
            // activas + fijas + comprimidas, como el Monitor de Actividad
            Some(100 * (campo(1) + campo(3) + campo(32)) * getpagesize() as u64 / total)
        }
    }
    pub fn temperaturas() -> (Option<u64>, Option<u64>) {
        (None, None) // macOS no las ofrece sin permisos de administrador
    }
}

use so::{cpu, ram, temperaturas};

#[cfg(test)]
mod pruebas {
    #[test]
    fn medidas_posibles() {
        let (l1, t1) = super::cpu().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        let (l2, t2) = super::cpu().unwrap();
        assert!(t2 > t1 && l2 >= l1 && l2 - l1 <= t2 - t1, "{l1} {t1} {l2} {t2}");
        let ram = super::ram().unwrap();
        assert!((1..=100).contains(&ram), "{ram}");
    }
}
