"""사용자가 승인한 프로세스만 종료한다. 자손은 건드리지 않는다."""

import os
from dataclasses import dataclass

from . import winapi
from .classify import protection_reasons
from .collect import take_snapshot

WAIT_SECONDS = 5
CLOSE_WINDOW = "닫기 요청"
FORCE = "강제 종료"


@dataclass(frozen=True)
class Target:
    pid: int
    created_us: int
    name: str
    private_bytes: int | None
    method: str


@dataclass(frozen=True)
class Approval:
    """확인 창에서 승인된 대상. request_approval 만 만든다."""

    targets: frozenset[Target]


@dataclass(frozen=True)
class Outcome:
    target: Target
    ok: bool
    message: str


@dataclass(frozen=True)
class Result:
    before: winapi.MemoryStatus
    after: winapi.MemoryStatus
    outcomes: list[Outcome]


def make_target(proc):
    method = CLOSE_WINDOW if winapi.program_windows(proc.pid) else FORCE
    return Target(proc.pid, proc.created_us, proc.name, proc.private_bytes, method)


def request_approval(targets, ask):
    """ask(targets) 가 True 를 돌려준 경우에만 승인을 만든다."""
    return Approval(frozenset(targets)) if ask(targets) is True else None


def _open(target):
    access = winapi.PROCESS_QUERY_LIMITED_INFORMATION | winapi.PROCESS_TERMINATE | winapi.SYNCHRONIZE
    try:
        return winapi.open_process(target.pid, access), None
    except OSError as error:
        if error.winerror == winapi.ERROR_INVALID_PARAMETER:
            return None, "이미 끝난 프로세스입니다."
        return None, f"프로세스를 열 수 없어 종료하지 않았습니다: {error.strerror}"


def _end(target, handle, snapshot, protected):
    """(성공 여부, 설명). 핸들이 열려 있는 동안 PID 는 재사용되지 않는다."""
    if winapi.process_times(handle)[0] // 10 != target.created_us:
        return False, "시작 시각이 점검 때와 달라 종료하지 않았습니다. 다른 프로세스입니다."
    if winapi.wait_exit(handle, 0):
        return False, "이미 끝난 프로세스입니다."
    current = snapshot.get(target.pid)
    if current is None or (current.created_us, current.name) != (target.created_us, target.name):
        return False, "다시 확인한 신원이 점검 때와 달라 종료하지 않았습니다."
    if target.pid in protected:
        return False, f"보호 대상이라 종료하지 않았습니다. {protected[target.pid]}"

    windows = winapi.program_windows(target.pid)
    if bool(windows) != (target.method == CLOSE_WINDOW):
        return False, "승인한 뒤 창 상태가 바뀌어 종료하지 않았습니다. 다시 선택해 주세요."
    if windows:
        for hwnd in windows:
            winapi.request_close(hwnd)
        if winapi.wait_exit(handle, WAIT_SECONDS):
            return True, "닫기 요청을 받고 끝났습니다."
        return False, f"닫기 요청을 보냈지만 {WAIT_SECONDS}초 안에 닫히지 않아 그대로 두었습니다."
    winapi.terminate(handle)
    if winapi.wait_exit(handle, WAIT_SECONDS):
        return True, "종료했습니다."
    return False, f"종료를 요청했지만 {WAIT_SECONDS}초 안에 끝난 것을 확인하지 못했습니다."


def execute(targets, approval, snapshot_source=take_snapshot):
    before = winapi.memory_status()
    approved = approval.targets if approval else frozenset()
    outcomes = []
    opened = []
    try:
        for target in targets:
            if target not in approved:
                outcomes.append(Outcome(target, False, "승인되지 않아 종료하지 않았습니다."))
                continue
            handle, problem = _open(target)
            if problem:
                outcomes.append(Outcome(target, False, problem))
            else:
                opened.append((target, handle))
        if opened:
            # 핸들을 모두 연 뒤에 읽어야 이 목록의 PID 가 같은 프로세스를 가리킨다.
            processes = snapshot_source()
            snapshot = {proc.pid: proc for proc in processes}
            protected = protection_reasons(processes, os.getpid(), winapi.own_sid())
            for target, handle in opened:
                try:
                    ok, message = _end(target, handle, snapshot, protected)
                except OSError as error:
                    ok, message = False, f"종료하지 못했습니다: {error.strerror}"
                outcomes.append(Outcome(target, ok, message))
    finally:
        for _, handle in opened:
            winapi.close_handle(handle)
    return Result(before, winapi.memory_status(), outcomes)
