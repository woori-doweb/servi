"""보호, 정리 후보, 일반 분류. 입력만 보고 판단하며 Windows API 를 부르지 않는다."""

import re
from dataclasses import dataclass

PROTECTED = "보호"
CANDIDATE = "정리 후보"
NORMAL = "일반"

CANDIDATE_CPU_PERCENT = 1.0
CANDIDATE_AGE_US = 30 * 60 * 1_000_000

_CORE = {
    "system idle process", "system", "secure system", "registry", "memory compression", "memcompression",
    "smss.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe", "lsass.exe", "lsaiso.exe",
    "svchost.exe", "dwm.exe", "fontdrvhost.exe", "sihost.exe", "taskhostw.exe", "ctfmon.exe", "conhost.exe",
    "dllhost.exe", "spoolsv.exe", "audiodg.exe", "logonui.exe", "userinit.exe", "wudfhost.exe", "wmiprvse.exe",
    "runtimebroker.exe", "shellhost.exe", "shellexperiencehost.exe", "startmenuexperiencehost.exe",
    "searchhost.exe", "searchindexer.exe", "textinputhost.exe", "applicationframehost.exe", "sppsvc.exe",
    "taskmgr.exe", "lockapp.exe", "useroobebroker.exe", "backgroundtaskhost.exe", "trustedinstaller.exe",
}  # fmt: skip
_ANTIVIRUS = re.compile(
    r"(msmpeng|mpdefendercoreservice|nissrv|mssense|sense\w+|smartscreen|securityhealth\w*"
    r"|v3\w*|asdsvc|ahnlab\w*|ay\w+\.aye|alyac\w*"
    r"|avast\w*|avg\w*|avp\w*|ekrn|egui|bdservicehost|bdagent|mbam\w*|mcshield|ccsvchst|nortonsecurity)(\.exe)?",
    re.IGNORECASE,
)
_CANDIDATE_FAMILY = re.compile(r"(gjc|claude|codex|node|bunx?|pythonw?|pyw?)([\d.\-_ ].*)?", re.IGNORECASE)

PARENT_ALIVE = "alive"
PARENT_GONE = "gone"
PARENT_REUSED = "reused"
PARENT_UNKNOWN = "unknown"


@dataclass(frozen=True)
class Verdict:
    kind: str
    reason: str


def parent_state(proc, by_pid):
    """(상태, 부모). 시작 시각을 비교할 수 없으면 부모가 있을 수 있다고 본다."""
    parent = by_pid.get(proc.ppid)
    if parent is None or parent.pid == proc.pid:
        return PARENT_GONE, None
    if parent.created_us is None or proc.created_us is None:
        return PARENT_UNKNOWN, parent
    if parent.created_us > proc.created_us:
        return PARENT_REUSED, None
    return PARENT_ALIVE, parent


def _ancestors(proc, by_pid):
    seen = {proc.pid}
    while True:
        _, proc = parent_state(proc, by_pid)
        if proc is None or proc.pid in seen:
            return
        seen.add(proc.pid)
        yield proc


def _is_herdr(proc):
    return (proc.name or "").lower() in ("herdr.exe", "herdr")


def protection_reasons(processes, self_pid, own_sid):
    """보호할 PID 와 그 근거 문장."""
    by_pid = {proc.pid: proc for proc in processes}
    own_ancestors = {proc.pid for proc in _ancestors(by_pid[self_pid], by_pid)} if self_pid in by_pid else set()
    reasons = {}
    for proc in processes:
        name = (proc.name or "").lower()
        if proc.pid == self_pid:
            reason = "이 프로그램 자신입니다."
        elif not name:
            reason = "프로세스 이름을 확인할 수 없습니다."
        elif name in _CORE:
            reason = "Windows 핵심 프로세스입니다."
        elif _ANTIVIRUS.fullmatch(name):
            reason = "백신 또는 보안 프로그램입니다."
        elif name == "explorer.exe":
            reason = "Windows 탐색기(explorer)입니다."
        elif _is_herdr(proc):
            reason = "herdr 입니다."
        elif herdr := next(filter(_is_herdr, _ancestors(proc, by_pid)), None):
            reason = f"herdr(PID {herdr.pid})의 자손입니다."
        elif proc.pid in own_ancestors:
            reason = "이 프로그램을 실행한 상위 프로세스입니다."
        elif proc.created_us is None:
            reason = "시작 시각을 확인할 수 없습니다."
        elif proc.owner is None:
            reason = "소유 계정을 확인할 수 없습니다."
        elif proc.owner != own_sid:
            reason = "다른 사용자 계정의 프로세스입니다."
        else:
            continue
        reasons[proc.pid] = reason
    return reasons


def _judge(proc, by_pid, now_us):
    stem = re.sub(r"\.exe$", "", proc.name, flags=re.IGNORECASE)
    if not _CANDIDATE_FAMILY.fullmatch(stem):
        return Verdict(NORMAL, "정리 후보로 보는 프로그램 계열이 아닙니다.")
    state, parent = parent_state(proc, by_pid)
    if state == PARENT_ALIVE:
        return Verdict(NORMAL, f"부모 프로세스 {parent.name or '확인 불가'}(PID {parent.pid})가 실행 중입니다.")
    if state == PARENT_UNKNOWN:
        return Verdict(NORMAL, "부모 프로세스가 있는지 확인할 수 없습니다.")
    if proc.cpu_percent is None:
        return Verdict(NORMAL, "CPU 사용량을 확인할 수 없습니다.")
    if proc.cpu_percent >= CANDIDATE_CPU_PERCENT:
        return Verdict(NORMAL, f"부모는 없지만 CPU 를 {proc.cpu_percent:.1f}% 쓰고 있습니다.")
    age_us = now_us - proc.created_us
    if age_us <= CANDIDATE_AGE_US:
        return Verdict(NORMAL, "부모는 없지만 시작한 지 30분이 넘지 않았습니다.")
    why = (
        f"부모 PID {proc.ppid} 는 나중에 시작한 다른 프로세스가 다시 쓰고 있어 부모가 없고"
        if state == PARENT_REUSED
        else f"부모(PID {proc.ppid})가 이미 끝났고"
    )
    minutes = age_us // 60_000_000
    return Verdict(CANDIDATE, f"{why}, 10초 CPU 가 1% 미만이며, 시작한 지 {minutes}분 지났습니다.")


def classify(processes, now_us, self_pid, own_sid):
    """PID 별 판정."""
    by_pid = {proc.pid: proc for proc in processes}
    protected = protection_reasons(processes, self_pid, own_sid)
    return {
        proc.pid: Verdict(PROTECTED, protected[proc.pid]) if proc.pid in protected else _judge(proc, by_pid, now_us)
        for proc in processes
    }
