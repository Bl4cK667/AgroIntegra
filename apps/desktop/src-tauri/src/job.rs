//! Windows: o app entra num Job Object com "matar ao fechar". Os processos que ele abre (o
//! WebView2 e o `node.exe` da interface embutida) herdam o job; se o app terminar de qualquer
//! jeito (travando, pelo Gerenciador de Tarefas), o Windows encerra todos juntos.
//!
//! Sem isso, um WebView2 órfão segura a pasta de dados (`EBWebView\lockfile`) e o app não abre de
//! novo ("Recurso solicitado em uso"); um `node.exe` órfão prende a porta da interface.

use windows_sys::Win32::Foundation::CloseHandle;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows_sys::Win32::System::Threading::GetCurrentProcess;

/// Chamar antes de criar a janela (o WebView2 precisa nascer dentro do job). O handle do job
/// fica aberto até o processo terminar; aí o Windows o fecha e encerra o resto do job.
pub fn kill_children_on_exit() {
    unsafe {
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if job.is_null() {
            return;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let configured = SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        ) != 0;
        // Se já estiver num job que não permite outro, segue sem (o app funciona igual).
        if !configured || AssignProcessToJobObject(job, GetCurrentProcess()) == 0 {
            CloseHandle(job);
        }
    }
}
