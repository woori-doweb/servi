"""프로세스 목록과 사용량 수집. 읽기만 한다. 읽지 못한 값은 None 이다."""

import json
import os
import subprocess
import time
from dataclasses import dataclass, replace

from . import winapi
from .redact import redact

MEASURE_SECONDS = 10
_FILETIME_UNIX_OFFSET_US = 11_644_473_600_000_000

_POWERSHELL = os.path.join(os.environ["SystemRoot"], r"System32\WindowsPowerShell\v1.0\powershell.exe")
_LIST_SCRIPT = """
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$rows = Get-CimInstance Win32_Process | ForEach-Object {
  [pscustomobject]@{
    pid = $_.ProcessId
    ppid = $_.ParentProcessId
    name = $_.Name
    created = $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() })
    cmd = $_.CommandLine
  }
}
ConvertTo-Json -Compress -InputObject @($rows)
"""


@dataclass(frozen=True)
class Proc:
    pid: int
    ppid: int
    name: str | None
    created_us: int | None  # FILETIME 기준 마이크로초
    command_line: str | None  # 이미 가린 값
    owner: str | None  # 소유 계정 SID
    cpu_percent: float | None = None  # 전체 논리 프로세서 = 100
    private_bytes: int | None = None


@dataclass(frozen=True)
class Scan:
    scanned_us: int
    measured_seconds: float
    cpu_percent: float
    memory: winapi.MemoryStatus
    processes: list[Proc]


def now_us():
    return time.time_ns() // 1000 + _FILETIME_UNIX_OFFSET_US


def to_unix_seconds(created_us):
    return (created_us - _FILETIME_UNIX_OFFSET_US) / 1_000_000


def _list_processes():
    result = subprocess.run(
        [_POWERSHELL, "-NoProfile", "-NonInteractive", "-Command", _LIST_SCRIPT],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        timeout=60,
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", "replace").strip()
        raise RuntimeError(f"프로세스 목록을 읽지 못했습니다: {detail}")
    procs = []
    for row in json.loads(result.stdout.decode("utf-8")):
        created, command_line = row["created"], row["cmd"]
        procs.append(
            Proc(
                pid=row["pid"],
                ppid=row["ppid"],
                name=row["name"] or None,
                # CIM 은 마이크로초까지만 주므로 모든 비교를 마이크로초로 맞춘다.
                created_us=None if created is None else created // 10,
                command_line=redact(command_line) if command_line else None,
                owner=None,
            )
        )
    return procs


def _read(function, handle):
    try:
        return function(handle)
    except OSError:
        return None


def _is_gone(pid):
    """핸들을 열 수 없는 프로세스가 이미 사라졌는지 본다. PID 0 은 원래 열 수 없다."""
    if pid == 0:
        return False
    try:
        handle = winapi.open_process(pid)
    except OSError as error:
        return error.winerror == winapi.ERROR_INVALID_PARAMETER
    winapi.close_handle(handle)
    return False


def _attach(procs):
    """(소유자를 채운 프로세스, 핸들 또는 None) 목록. 그 사이 끝났거나 PID 가 재사용된 것은 뺀다."""
    attached = []
    for proc in procs:
        try:
            handle = winapi.open_process(proc.pid)
        except OSError:
            if not _is_gone(proc.pid):
                attached.append((proc, None))
            continue
        times = _read(winapi.process_times, handle)
        reused = times and proc.created_us is not None and times[0] // 10 != proc.created_us
        if reused or not _read(winapi.is_running, handle):
            winapi.close_handle(handle)
            continue
        attached.append((replace(proc, owner=_read(winapi.owner_sid, handle)), handle))
    return attached


def take_snapshot():
    """사용량 측정 없이 신원 정보만 읽는다."""
    attached = _attach(_list_processes())
    for _, handle in attached:
        if handle:
            winapi.close_handle(handle)
    return [proc for proc, _ in attached]


def scan(on_measure=lambda: None, seconds=MEASURE_SECONDS):
    """목록을 읽고 seconds 동안 CPU 사용량을 잰다. 오래 걸리므로 화면 스레드에서 부르지 않는다."""
    attached = _attach(_list_processes())
    cores = os.cpu_count()
    try:
        on_measure()
        system_start = winapi.system_times()
        started = time.perf_counter()
        first = [
            (_read(winapi.process_times, handle), time.perf_counter()) if handle else None for _, handle in attached
        ]
        time.sleep(seconds)
        system_end = winapi.system_times()
        measured = time.perf_counter() - started

        processes = []
        for (proc, handle), before in zip(attached, first):
            if handle is None:
                if not _is_gone(proc.pid):
                    processes.append(proc)
                continue
            if not _read(winapi.is_running, handle):
                continue
            after, at = _read(winapi.process_times, handle), time.perf_counter()
            cpu = None
            if before[0] and after:
                cpu = (after[1] - before[0][1]) / 1e7 / (at - before[1]) / cores * 100
            processes.append(replace(proc, cpu_percent=cpu, private_bytes=_read(winapi.private_bytes, handle)))
    finally:
        for _, handle in attached:
            if handle:
                winapi.close_handle(handle)

    idle = system_end[0] - system_start[0]
    total = system_end[1] - system_start[1]
    return Scan(
        scanned_us=now_us(),
        measured_seconds=measured,
        cpu_percent=(total - idle) / total * 100,
        memory=winapi.memory_status(),
        processes=processes,
    )
