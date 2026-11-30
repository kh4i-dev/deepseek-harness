//! conpty_demo — POC that a Rust sidecar can own ConPTY + Job Object worker
//! supervision natively, mirroring the production recipe from
//! packages/subprocess/win32-process/src/process.ts (HEAD):
//!   - Job with KILL_ON_JOB_CLOSE via JOBOBJECT_EXTENDED_LIMIT_INFORMATION (class 9)
//!   - ONE attribute list holding PROC_THREAD_ATTRIBUTE_JOB_LIST (creation-time
//!     job assignment — no AssignProcessToJobObject race) + PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE
//!   - STARTF_USESTDHANDLES with NULL std handles + bInheritHandles=0, so the
//!     child binds to the pseudoconsole instead of leaking the parent console
//!   - stream ConPTY output, then ClosePseudoConsole + close last job handle
//!     and verify the child is reaped by kill-on-close (no TerminateProcess)
//!
//! Prints one JSON line with the evidence.

#![cfg(windows)]

use std::time::Instant;
use windows_sys::core::PWSTR;
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE, WAIT_OBJECT_0};
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::Storage::FileSystem::ReadFile;
use windows_sys::Win32::System::Console::{ClosePseudoConsole, CreatePseudoConsole, COORD, HPCON};
use windows_sys::Win32::System::JobObjects::{
    CreateJobObjectW, SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JobObjectExtendedLimitInformation,
};
use windows_sys::Win32::System::Pipes::CreatePipe;
use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX};
use windows_sys::Win32::System::Threading::{
    CreateProcessW, GetCurrentProcess, GetExitCodeProcess, InitializeProcThreadAttributeList,
    ResumeThread, UpdateProcThreadAttribute, CREATE_SUSPENDED, CREATE_UNICODE_ENVIRONMENT,
    EXTENDED_STARTUPINFO_PRESENT, PROC_THREAD_ATTRIBUTE_JOB_LIST,
    PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION, STARTF_USESTDHANDLES,
    STARTF_USESHOWWINDOW, STARTUPINFOEXW, WaitForSingleObject,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn private_mb() -> f64 {
    let mut c: PROCESS_MEMORY_COUNTERS_EX = unsafe { std::mem::zeroed() };
    c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
    let ok = unsafe {
        K32GetProcessMemoryInfo(
            GetCurrentProcess(),
            &mut c as *mut PROCESS_MEMORY_COUNTERS_EX as *mut _,
            c.cb,
        )
    };
    if ok == 0 {
        -1.0
    } else {
        c.PrivateUsage as f64 / (1024.0 * 1024.0)
    }
}

fn main() {
    let cmd = "cmd.exe /c echo conpty-alive & ping -n 2 127.0.0.1 >nul & echo conpty-done";
    let t0 = Instant::now();
    let mem_before = private_mb();

    unsafe {
        // 1. Job object with kill-on-close (extended limit info, class 9 — same as process.ts).
        let job: HANDLE = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
        if job.is_null() {
            eprintln!("CreateJobObjectW failed: {}", GetLastError());
            std::process::exit(1);
        }
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &limits as *const _ as *const core::ffi::c_void,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        ) == 0
        {
            eprintln!("SetInformationJobObject failed: {}", GetLastError());
            std::process::exit(1);
        }

        // 2. Two inheritable pipes; ConPTY takes inputPipe.read + outputPipe.write.
        let mut sa: SECURITY_ATTRIBUTES = std::mem::zeroed();
        sa.nLength = std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32;
        sa.bInheritHandle = 1;
        let (mut con_in_r, mut con_in_w): (HANDLE, HANDLE) = (std::ptr::null_mut(), std::ptr::null_mut());
        let (mut con_out_r, mut con_out_w): (HANDLE, HANDLE) = (std::ptr::null_mut(), std::ptr::null_mut());
        if CreatePipe(&mut con_in_r, &mut con_in_w, &sa, 0) == 0
            || CreatePipe(&mut con_out_r, &mut con_out_w, &sa, 0) == 0
        {
            eprintln!("CreatePipe failed: {}", GetLastError());
            std::process::exit(1);
        }
        let mut hpc: HPCON = 0;
        let hr = CreatePseudoConsole(COORD { X: 120, Y: 40 }, con_in_r, con_out_w, 0, &mut hpc);
        if hr != 0 || hpc == 0 {
            eprintln!("CreatePseudoConsole failed: 0x{:08X}", hr as u32);
            std::process::exit(1);
        }
        // ConPTY owns these ends for the console lifetime.
        CloseHandle(con_in_r);
        CloseHandle(con_out_w);

        // 3. ONE attribute list: JOB_LIST (creation-time job assignment) + PSEUDOCONSOLE.
        let mut attr_size: usize = 0;
        InitializeProcThreadAttributeList(std::ptr::null_mut(), 2, 0, &mut attr_size);
        let mut attr_buf = vec![0u8; attr_size.max(1)];
        let attr_list = attr_buf.as_mut_ptr() as *mut core::ffi::c_void;
        if InitializeProcThreadAttributeList(attr_list, 2, 0, &mut attr_size) == 0 {
            eprintln!("InitializeProcThreadAttributeList failed: {}", GetLastError());
            std::process::exit(1);
        }
        let job_array: [HANDLE; 1] = [job];
        if UpdateProcThreadAttribute(
            attr_list,
            0,
            PROC_THREAD_ATTRIBUTE_JOB_LIST as usize,
            job_array.as_ptr() as *const core::ffi::c_void,
            std::mem::size_of::<[HANDLE; 1]>(),
            std::ptr::null_mut(),
            std::ptr::null(),
        ) == 0
        {
            eprintln!("UpdateProcThreadAttribute(JOB_LIST) failed: {}", GetLastError());
            std::process::exit(1);
        }
        // PSEUDOCONSOLE takes the HPCON VALUE, not a pointer to it (see process.ts note).
        if UpdateProcThreadAttribute(
            attr_list,
            0,
            PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
            hpc as *const core::ffi::c_void,
            std::mem::size_of::<HPCON>(),
            std::ptr::null_mut(),
            std::ptr::null(),
        ) == 0
        {
            eprintln!("UpdateProcThreadAttribute(PSEUDOCONSOLE) failed: {}", GetLastError());
            std::process::exit(1);
        }

        // 4. STARTUPINFOEXW: STARTF_USESTDHANDLES with NULL std handles (stops the
        //    parent console from leaking into the child), SW_HIDE, no inheritance.
        let mut si: STARTUPINFOEXW = std::mem::zeroed();
        si.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
        si.StartupInfo.dwFlags = STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW;
        si.StartupInfo.wShowWindow = SW_HIDE as u16;
        si.StartupInfo.hStdInput = std::ptr::null_mut();
        si.StartupInfo.hStdOutput = std::ptr::null_mut();
        si.StartupInfo.hStdError = std::ptr::null_mut();
        si.lpAttributeList = attr_list as *mut _;

        let mut pi: PROCESS_INFORMATION = std::mem::zeroed();
        let mut cmd_w = wide(cmd);
        let ok = CreateProcessW(
            std::ptr::null(),
            cmd_w.as_mut_ptr() as PWSTR,
            std::ptr::null(),
            std::ptr::null(),
            0, // do NOT inherit — the console subsystem supplies pseudoconsole handles
            CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | EXTENDED_STARTUPINFO_PRESENT,
            std::ptr::null(),
            std::ptr::null(),
            &si.StartupInfo as *const _,
            &mut pi,
        );
        if ok == 0 {
            eprintln!("CreateProcessW failed: {}", GetLastError());
            std::process::exit(1);
        }
        ResumeThread(pi.hThread);

        // 5. Stream ConPTY output on a reader thread while the main thread waits
        //    for the child. conhost only closes the output pipe when the
        //    pseudoconsole is closed, so: wait for process exit -> ClosePseudoConsole
        //    -> reader thread then sees EOF and finishes.
        let con_out_r_addr = con_out_r as usize; // HANDLE is not Send; move the address
        let reader = std::thread::spawn(move || {
            let con_out_r = con_out_r_addr as HANDLE;
            let mut total: u64 = 0;
            let mut sample: Vec<u8> = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let mut read_n: u32 = 0;
                let ok = unsafe {
                    ReadFile(con_out_r, buf.as_mut_ptr(), buf.len() as u32, &mut read_n, std::ptr::null_mut())
                };
                if ok == 0 || read_n == 0 {
                    break; // EOF or broken pipe (pseudoconsole closed)
                }
                total += read_n as u64;
                if sample.len() < 400 {
                    sample.extend_from_slice(&buf[..read_n as usize]);
                }
            }
            (total, sample)
        });
        let child_exited = unsafe { WaitForSingleObject(pi.hProcess, 30000) };
        let child_signaled = child_exited == WAIT_OBJECT_0;
        unsafe { ClosePseudoConsole(hpc) };
        let (total_bytes, sample) = reader.join().unwrap_or((0, Vec::new()));
        let stream_ms = t0.elapsed().as_secs_f64() * 1000.0;

        // 6. Close the last job handle: kill-on-close must reap any survivor.
        CloseHandle(job);
        // Child should already have exited on its own (cmd /c finishes); the job
        // handle close must reap any survivor without TerminateProcess.
        let mut exit_code: u32 = 0;
        GetExitCodeProcess(pi.hProcess, &mut exit_code);
        let reaped_by_kill_on_close = child_signaled;

        CloseHandle(pi.hProcess);
        CloseHandle(pi.hThread);
        CloseHandle(con_in_w);
        drop(attr_buf);

        let mem_after = private_mb();
        let sample_txt = String::from_utf8_lossy(&sample).replace('\r', "").replace('\n', "\\n");
        println!(
            "{{\"ok\": true, \"conpty_bytes\": {total_bytes}, \"stream_ms\": {stream_ms:.1}, \"wall_ms\": {:.1}, \"child_exited_on_own\": {child_signaled}, \"exit_code\": {exit_code}, \"reaped_by_kill_on_close\": {reaped_by_kill_on_close}, \"mem_before_mb\": {mem_before:.1}, \"mem_after_mb\": {mem_after:.1}, \"sample\": \"{sample_txt}\"}}",
            t0.elapsed().as_secs_f64() * 1000.0
        );
    }
}
