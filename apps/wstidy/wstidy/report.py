"""점검 결과를 표시용 문자열과 JSON 자료로 바꾼다."""

from collections import Counter
from datetime import datetime

from .classify import CANDIDATE, NORMAL, PROTECTED
from .collect import to_unix_seconds

UNKNOWN = "확인 불가"


def known(value):
    return UNKNOWN if value is None else value


def percent(value):
    return UNKNOWN if value is None else f"{value:.1f}%"


def size(value):
    if value is None:
        return UNKNOWN
    if abs(value) >= 1024**3:
        return f"{value / 1024**3:.2f} GB"
    return f"{value / 1024**2:.1f} MB"


def moment(created_us):
    if created_us is None:
        return UNKNOWN
    return datetime.fromtimestamp(to_unix_seconds(created_us)).strftime("%Y-%m-%d %H:%M:%S")


def as_dict(scan, verdicts):
    kinds = Counter(verdict.kind for verdict in verdicts.values())
    processes = scan.processes
    memory = scan.memory
    return {
        "scanned_at": moment(scan.scanned_us),
        "measured_seconds": round(scan.measured_seconds, 2),
        "system": {
            "cpu_percent": round(scan.cpu_percent, 1),
            "physical_total_bytes": memory.physical_total,
            "physical_used_bytes": memory.physical_used,
            "commit_limit_bytes": memory.commit_limit,
            "commit_used_bytes": memory.commit_used,
        },
        "counts": {
            "total": len(processes),
            **{kind: kinds[kind] for kind in (PROTECTED, CANDIDATE, NORMAL)},
        },
        "unreadable": {
            "cpu_percent": sum(proc.cpu_percent is None for proc in processes),
            "private_bytes": sum(proc.private_bytes is None for proc in processes),
            "started_at": sum(proc.created_us is None for proc in processes),
            "command_line": sum(proc.command_line is None for proc in processes),
            "owner": sum(proc.owner is None for proc in processes),
        },
        "processes": [
            {
                "pid": proc.pid,
                "parent_pid": proc.ppid,
                "name": known(proc.name),
                "class": verdicts[proc.pid].kind,
                "reason": verdicts[proc.pid].reason,
                "cpu_percent": known(None if proc.cpu_percent is None else round(proc.cpu_percent, 2)),
                "private_bytes": known(proc.private_bytes),
                "started_at": moment(proc.created_us),
                "command_line": known(proc.command_line),
            }
            for proc in processes
        ],
    }
