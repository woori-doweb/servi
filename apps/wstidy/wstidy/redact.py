"""명령줄에서 비밀 값과 URL 계정 정보를 가린다. 애매하면 더 가리는 쪽을 택한다."""

import re
import subprocess

from . import winapi

MASK = "***"

_SENSITIVE = re.compile(r"key|pass|auth|token|secret|pwd|cred|cookie|bearer|jwt", re.IGNORECASE)
_URL_ACCOUNT = re.compile(r"""(://)(?:[^\s"'/:@]*:[^\s"']*|[^\s"'/]*)@""")
_WORD_ONLY = re.compile(r"[-/]*([\w.\-]+)")
# 단어를 한 번씩만 훑는다. 정규식이 되짚으면 긴 명령줄에서 GIL 을 오래 쥐어 창이 멈춘다.
_WORD = re.compile(r"""([\w.\-]+)(\\?["']?(?:\s*[=:]\s*|\s+))?""")


def _is_name(argument):
    """인자 전체가 이름이면 값은 다음 인자다. PowerShell 의 -ExecutionPolicy Bypass 는 이름이 아니다."""
    word = _WORD_ONLY.fullmatch(argument)
    return bool(word and argument.lower() != "bypass" and _SENSITIVE.search(word[1]))


def _value_start(argument):
    """인자 안에서 이름과 구분자 뒤, 곧 값이 시작하는 위치. 없으면 None."""
    for word in _WORD.finditer(argument):
        if word[2] and _SENSITIVE.search(word[1]):
            return word.end()
    return None


def _opens_single_quote(value):
    return value.startswith("'") and not (len(value) > 1 and value.endswith("'"))


def redact(command_line):
    if not command_line.strip():
        return command_line
    program, *arguments = winapi.split_command_line(command_line)
    shown = [_URL_ACCOUNT.sub(rf"\1{MASK}@", program)]
    value_next = False
    in_quote = False
    for argument in arguments:
        if in_quote:
            shown.append(MASK)
            in_quote = not argument.endswith("'")
            continue
        if value_next:
            if argument in ("=", ":"):
                shown.append(argument)
                continue
            shown.append(MASK)
            in_quote = _opens_single_quote(argument)
            # 값 자리에 또 이름이 오면(--use-keychain --password x) 그다음도 값이다.
            value_next = _is_name(argument) or _value_start(argument) == len(argument)
            continue
        argument = _URL_ACCOUNT.sub(rf"\1{MASK}@", argument)
        start = _value_start(argument)
        if start is not None:
            value = argument[start:]
            shown.append(argument[:start] + (MASK if value else ""))
            value_next = not value
            in_quote = _opens_single_quote(value)
        else:
            shown.append(argument)
            value_next = _is_name(argument)
    return subprocess.list2cmdline(shown)
