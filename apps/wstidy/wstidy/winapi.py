"""ctypes Windows API 묶음. 판단은 하지 않고 읽기, 닫기 요청, 종료 호출만 제공한다."""

import ctypes
from ctypes import wintypes as w
from dataclasses import dataclass

PROCESS_TERMINATE = 0x0001
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
SYNCHRONIZE = 0x00100000
ERROR_INVALID_PARAMETER = 87
_TOKEN_QUERY = 0x0008
_TOKEN_USER = 1
_STILL_ACTIVE = 259
_WAIT_OBJECT_0 = 0
_WAIT_TIMEOUT = 258
_WM_CLOSE = 0x0010
_GW_OWNER = 4
# 콘솔 창은 conhost 의 것인데 소유 PID 는 콘솔에 붙은 프로그램으로 보고된다.
# 닫으면 같은 콘솔의 다른 프로세스까지 끝나므로 프로그램의 창으로 치지 않는다.
_CONSOLE_CLASSES = {"ConsoleWindowClass", "PseudoConsoleWindow"}

_k32 = ctypes.WinDLL("kernel32", use_last_error=True)
_adv = ctypes.WinDLL("advapi32", use_last_error=True)
_u32 = ctypes.WinDLL("user32", use_last_error=True)
_shell = ctypes.WinDLL("shell32", use_last_error=True)

_FT = ctypes.POINTER(w.FILETIME)
_ENUM_PROC = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)


class _MemoryCounters(ctypes.Structure):
    _fields_ = [
        ("cb", w.DWORD),
        ("PageFaultCount", w.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
        ("PrivateUsage", ctypes.c_size_t),
    ]


class _PerformanceInfo(ctypes.Structure):
    _fields_ = [
        ("cb", w.DWORD),
        ("CommitTotal", ctypes.c_size_t),
        ("CommitLimit", ctypes.c_size_t),
        ("CommitPeak", ctypes.c_size_t),
        ("PhysicalTotal", ctypes.c_size_t),
        ("PhysicalAvailable", ctypes.c_size_t),
        ("SystemCache", ctypes.c_size_t),
        ("KernelTotal", ctypes.c_size_t),
        ("KernelPaged", ctypes.c_size_t),
        ("KernelNonpaged", ctypes.c_size_t),
        ("PageSize", ctypes.c_size_t),
        ("HandleCount", w.DWORD),
        ("ProcessCount", w.DWORD),
        ("ThreadCount", w.DWORD),
    ]


def _declare(function, restype, *argtypes):
    function.restype = restype
    function.argtypes = argtypes


_declare(_k32.OpenProcess, w.HANDLE, w.DWORD, w.BOOL, w.DWORD)
_declare(_k32.CloseHandle, w.BOOL, w.HANDLE)
_declare(_k32.GetCurrentProcess, w.HANDLE)
_declare(_k32.GetProcessTimes, w.BOOL, w.HANDLE, _FT, _FT, _FT, _FT)
_declare(_k32.GetSystemTimes, w.BOOL, _FT, _FT, _FT)
_declare(_k32.GetExitCodeProcess, w.BOOL, w.HANDLE, ctypes.POINTER(w.DWORD))
_declare(_k32.TerminateProcess, w.BOOL, w.HANDLE, w.UINT)
_declare(_k32.WaitForSingleObject, w.DWORD, w.HANDLE, w.DWORD)
_declare(_k32.LocalFree, ctypes.c_void_p, ctypes.c_void_p)
_declare(_k32.K32GetProcessMemoryInfo, w.BOOL, w.HANDLE, ctypes.POINTER(_MemoryCounters), w.DWORD)
_declare(_k32.K32GetPerformanceInfo, w.BOOL, ctypes.POINTER(_PerformanceInfo), w.DWORD)
_declare(_adv.OpenProcessToken, w.BOOL, w.HANDLE, w.DWORD, ctypes.POINTER(w.HANDLE))
_declare(
    _adv.GetTokenInformation, w.BOOL, w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD, ctypes.POINTER(w.DWORD)
)
_declare(_adv.ConvertSidToStringSidW, w.BOOL, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))
_declare(_u32.EnumWindows, w.BOOL, _ENUM_PROC, w.LPARAM)
_declare(_u32.IsWindowVisible, w.BOOL, w.HWND)
_declare(_u32.GetWindow, w.HWND, w.HWND, w.UINT)
_declare(_u32.GetWindowThreadProcessId, w.DWORD, w.HWND, ctypes.POINTER(w.DWORD))
_declare(_u32.GetClassNameW, ctypes.c_int, w.HWND, w.LPWSTR, ctypes.c_int)
_declare(_u32.PostMessageW, w.BOOL, w.HWND, w.UINT, w.WPARAM, w.LPARAM)
_declare(_shell.CommandLineToArgvW, ctypes.POINTER(w.LPWSTR), w.LPCWSTR, ctypes.POINTER(ctypes.c_int))


@dataclass(frozen=True)
class MemoryStatus:
    physical_total: int
    physical_used: int
    commit_limit: int
    commit_used: int


def _error():
    return ctypes.WinError(ctypes.get_last_error())


def _ticks(filetime):
    return (filetime.dwHighDateTime << 32) | filetime.dwLowDateTime


def open_process(pid, access=PROCESS_QUERY_LIMITED_INFORMATION):
    """핸들을 연다. 실패하면 winerror 가 담긴 OSError 를 낸다."""
    handle = _k32.OpenProcess(access, False, pid)
    if not handle:
        raise _error()
    return handle


def close_handle(handle):
    _k32.CloseHandle(handle)


def process_times(handle):
    """(시작 시각, 누적 CPU 시간). 단위는 100ns 이고 시작 시각은 FILETIME 이다."""
    created, exited, kernel, user = (w.FILETIME() for _ in range(4))
    if not _k32.GetProcessTimes(handle, created, exited, kernel, user):
        raise _error()
    return _ticks(created), _ticks(kernel) + _ticks(user)


def is_running(handle):
    code = w.DWORD()
    if not _k32.GetExitCodeProcess(handle, code):
        raise _error()
    return code.value == _STILL_ACTIVE


def private_bytes(handle):
    counters = _MemoryCounters(cb=ctypes.sizeof(_MemoryCounters))
    if not _k32.K32GetProcessMemoryInfo(handle, counters, counters.cb):
        raise _error()
    return counters.PrivateUsage


def owner_sid(handle):
    token = w.HANDLE()
    if not _adv.OpenProcessToken(handle, _TOKEN_QUERY, token):
        raise _error()
    try:
        size = w.DWORD()
        _adv.GetTokenInformation(token, _TOKEN_USER, None, 0, size)
        buffer = ctypes.create_string_buffer(size.value)
        if not _adv.GetTokenInformation(token, _TOKEN_USER, buffer, size, size):
            raise _error()
        # TOKEN_USER 의 첫 필드가 SID 포인터다.
        sid = ctypes.c_void_p.from_buffer(buffer)
        text = ctypes.c_void_p()
        if not _adv.ConvertSidToStringSidW(sid, text):
            raise _error()
        try:
            return ctypes.wstring_at(text.value)
        finally:
            _k32.LocalFree(text)
    finally:
        _k32.CloseHandle(token)


def own_sid():
    return owner_sid(_k32.GetCurrentProcess())


def system_times():
    """(유휴, 전체) CPU 시간. 커널 시간에는 유휴 시간이 들어 있다."""
    idle, kernel, user = (w.FILETIME() for _ in range(3))
    if not _k32.GetSystemTimes(idle, kernel, user):
        raise _error()
    return _ticks(idle), _ticks(kernel) + _ticks(user)


def memory_status():
    info = _PerformanceInfo(cb=ctypes.sizeof(_PerformanceInfo))
    if not _k32.K32GetPerformanceInfo(info, info.cb):
        raise _error()
    page = info.PageSize
    return MemoryStatus(
        physical_total=info.PhysicalTotal * page,
        physical_used=(info.PhysicalTotal - info.PhysicalAvailable) * page,
        commit_limit=info.CommitLimit * page,
        commit_used=info.CommitTotal * page,
    )


def split_command_line(text):
    count = ctypes.c_int()
    argv = _shell.CommandLineToArgvW(text, count)
    if not argv:
        raise _error()
    try:
        return [argv[i] for i in range(count.value)]
    finally:
        _k32.LocalFree(ctypes.cast(argv, ctypes.c_void_p))


def program_windows(pid):
    """프로세스가 가진, 화면에 보이는 최상위 창 목록. 콘솔 창은 뺀다."""
    found = []

    def visit(hwnd, _):
        owner_pid = w.DWORD()
        _u32.GetWindowThreadProcessId(hwnd, owner_pid)
        if owner_pid.value == pid and _u32.IsWindowVisible(hwnd) and not _u32.GetWindow(hwnd, _GW_OWNER):
            name = ctypes.create_unicode_buffer(256)
            _u32.GetClassNameW(hwnd, name, 256)
            if name.value not in _CONSOLE_CLASSES:
                found.append(hwnd)
        return True

    if not _u32.EnumWindows(_ENUM_PROC(visit), 0):
        raise _error()
    return found


def request_close(hwnd):
    if not _u32.PostMessageW(hwnd, _WM_CLOSE, 0, 0):
        raise _error()


def terminate(handle):
    if not _k32.TerminateProcess(handle, 1):
        raise _error()


def wait_exit(handle, seconds):
    """제한 시간 안에 끝났으면 True."""
    result = _k32.WaitForSingleObject(handle, int(seconds * 1000))
    if result == _WAIT_OBJECT_0:
        return True
    if result == _WAIT_TIMEOUT:
        return False
    raise _error()


def enable_dpi_awareness():
    # 이미 정해져 있으면 실패 코드를 돌려줄 뿐이라 결과를 보지 않는다.
    ctypes.WinDLL("shcore").SetProcessDpiAwareness(1)
