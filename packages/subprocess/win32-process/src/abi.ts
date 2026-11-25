/** Generic Win32 process, stdio, and Job Object constants verified on x64. */

/** STARTUPINFOW uses the standard input, output, and error handles. */
export const STARTF_USESTDHANDLES = 0x00000100
/** STARTUPINFOW applies wShowWindow when creating a console window. */
export const STARTF_USESHOWWINDOW = 0x00000001
/** Initial window visibility that preserves the child's console attachment. */
export const SW_HIDE = 0
/** HandleInformation flag that permits child inheritance. */
export const HANDLE_FLAG_INHERIT = 0x1
/** Infinite WaitForSingleObject timeout. */
export const INFINITE = 0xFFFFFFFF
/** WaitForSingleObject returned because a zero-time probe is not signalled. */
export const WAIT_TIMEOUT = 258
/** CreateProcess flag that prevents user code from running before resume. */
export const CREATE_SUSPENDED = 0x4
/** CreateProcess flag selecting a UTF-16 environment block. */
export const CREATE_UNICODE_ENVIRONMENT = 0x400
/** GetStdHandle selector for standard input. */
export const STD_INPUT_HANDLE = -10
/** GetStdHandle selector for standard output. */
export const STD_OUTPUT_HANDLE = -11
/** GetStdHandle selector for standard error. */
export const STD_ERROR_HANDLE = -12
/** FormatMessage reads the operating system message table. */
export const FORMAT_MESSAGE_FROM_SYSTEM = 0x00001000
/** FormatMessage leaves insertion placeholders uninterpreted. */
export const FORMAT_MESSAGE_IGNORE_INSERTS = 0x00000200
/** Win32 code reporting a caller-provided buffer is too small. */
export const ERROR_INSUFFICIENT_BUFFER = 122
/** Win32 code reporting that the other pipe end closed. */
export const ERROR_BROKEN_PIPE = 109
/** Win32 code reporting that a handle is invalid (closed/destroyed). */
export const ERROR_INVALID_HANDLE = 6
/** Win32 code reporting that a pipe has no remaining data. */
export const ERROR_NO_DATA = 232
/** Job limit that terminates every member when the final Job handle closes. */
export const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
/** QueryInformationJobObject class for basic accounting and active-process count. */
export const JobObjectBasicAccountingInformation = 1
/** QueryInformationJobObject class for the assigned process id list. */
export const JobObjectBasicProcessIdList = 3
/** JOBOBJECT_BASIC_PROCESS_ID_LIST header size (two 32-bit count fields, verified by probe). */
export const JOBOBJECT_BASIC_PROCESS_ID_LIST_HEADER_SIZE = 8
/** Byte offset of NumberOfProcessIdsInList (uint32) in JOBOBJECT_BASIC_PROCESS_ID_LIST. */
export const JOBOBJECT_BASIC_PROCESS_ID_LIST_COUNT_OFFSET = 4
/** Byte offset of the first ULONG_PTR ProcessIdList entry in JOBOBJECT_BASIC_PROCESS_ID_LIST. */
export const JOBOBJECT_BASIC_PROCESS_ID_LIST_FIRST_OFFSET = 8
/** SetInformationJobObject class for JOBOBJECT_EXTENDED_LIMIT_INFORMATION. */
export const JobObjectExtendedLimitInformation = 9
/** x64 JOBOBJECT_BASIC_ACCOUNTING_INFORMATION byte size. */
export const JOBOBJECT_BASIC_ACCOUNTING_SIZE = 48
/** Byte offset of ActiveProcesses in JOBOBJECT_BASIC_ACCOUNTING_INFORMATION. */
export const JOBOBJECT_BASIC_ACCOUNTING_ACTIVE_PROCESSES_OFFSET = 40
/** x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION byte size. */
export const JOBOBJECT_EXTENDED_LIMIT_SIZE = 144
/** Byte offset of BasicLimitInformation.LimitFlags in the extended Job record. */
export const JOBOBJECT_EXTENDED_LIMIT_FLAGS_OFFSET = 16
/** Process access right to wait on a process handle. */
export const PROCESS_SYNCHRONIZE = 0x00100000
/** Process access right to query limited information (incl. GetProcessTimes). */
export const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
/** x64 STARTUPINFOW byte size verified by the native probe. */
export const STARTUPINFOW_SIZE = 104
/** x64 STARTUPINFOEXW byte size: STARTUPINFOW plus one trailing PVOID attribute list. */
export const STARTUPINFOEXW_SIZE = 112
/** Creation flag telling CreateProcessW that lpStartupInfo is a STARTUPINFOEXW. */
export const EXTENDED_STARTUPINFO_PRESENT = 0x00080000
/** Proc thread attribute carrying the Job handle list at process creation time. */
export const PROC_THREAD_ATTRIBUTE_JOB_LIST = 0x0002000D
/** Proc thread attribute binding a child to a HPCON pseudoconsole (ConPTY). */
export const PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE = 0x00020016
/** CreatePseudoConsole flags: inherit the cursor position is not needed (0). */
export const PSEUDOCONSOLE_DEFAULT_FLAGS = 0
/** ConPTY is available from Windows 10 1809; callers probe instead of assuming. */
export const ERROR_PROC_NOT_FOUND = 127
/** Win32 code for a missing API (pre-Windows-10 attribute-list support). */
export const ERROR_INVALID_FUNCTION = 1
/** x64 PROCESS_INFORMATION byte size verified by the native probe. */
export const PROCESS_INFORMATION_SIZE = 24
/** Console control event code for Ctrl+C (CTRL_C_EVENT). */
export const CONSOLE_CTRL_C = 0x00000003
/** Console control event code for Ctrl+Break (CTRL_BREAK_EVENT). */
export const CONSOLE_CTRL_BREAK = 0x0000006f
