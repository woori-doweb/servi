"""종료 시험은 이 파일이 직접 띄운 자식 프로세스만 대상으로 한다."""

import json
import os
import subprocess
import sys
import time
import tkinter as tk
import unittest
from dataclasses import replace
from unittest import mock

from wstidy import classify, collect, report, terminate, ui, winapi
from wstidy.collect import Proc
from wstidy.redact import redact

ME = "S-1-5-21-1"
MINUTE = 60_000_000
NOW = 1_000 * MINUTE
SELF_PID = 9000


def proc(pid, name="node.exe", ppid=1, created=0, owner=ME, cpu=0.0, **more):
    return Proc(pid, ppid, name, created, more.pop("command_line", "x"), owner, cpu, more.pop("private_bytes", 1))


def judge(*processes):
    return classify.classify(list(processes), NOW, SELF_PID, ME)


class ClassifyTest(unittest.TestCase):
    def test_orphan_idle_old_is_candidate(self):
        for name in ("gjc.exe", "claude.exe", "codex.exe", "node.exe", "bun.exe", "python.exe", "pythonw.exe"):
            self.assertEqual(judge(proc(10, name))[10].kind, classify.CANDIDATE, name)

    def test_candidate_conditions_are_all_required(self):
        parent = proc(1, "cmd.exe")
        cases = {
            "계열 아님": [proc(10, "notepad.exe")],
            "이름 일부만 같음": [proc(10, "bundler.exe")],
            "부모 있음": [parent, proc(10, created=5)],
            "CPU 1퍼센트": [proc(10, cpu=1.0)],
            "CPU 확인 불가": [proc(10, cpu=None)],
            "정확히 30분": [proc(10, created=NOW - 30 * MINUTE)],
            "부모 시작 시각 확인 불가": [proc(1, "cmd.exe", created=None), proc(10)],
        }
        for label, processes in cases.items():
            self.assertEqual(judge(*processes)[10].kind, classify.NORMAL, label)

    def test_reused_parent_pid_means_no_parent(self):
        verdict = judge(proc(1, "cmd.exe", created=100), proc(10, created=50))[10]
        self.assertEqual(verdict.kind, classify.CANDIDATE)
        self.assertIn("다시 쓰고", verdict.reason)

    def test_reused_herdr_pid_does_not_protect(self):
        self.assertEqual(judge(proc(1, "herdr.exe", created=100), proc(10, created=50))[10].kind, classify.CANDIDATE)

    def test_protected(self):
        processes = [
            proc(20, "svchost.exe"),
            proc(21, "MsMpEng.exe"),
            proc(22, "explorer.exe"),
            proc(30, "herdr.exe"),
            proc(31, "bash.exe", ppid=30, created=1),
            proc(32, "node.exe", ppid=31, created=2),
            proc(40, "pwsh.exe"),
            proc(41, "cmd.exe", ppid=40, created=1),
            proc(SELF_PID, "python.exe", ppid=41, created=2),
            proc(50, owner="S-1-5-21-2"),
            proc(51, owner=None),
            proc(52, created=None),
            proc(53, name=None),
        ]
        for pid, verdict in judge(*processes).items():
            self.assertEqual(verdict.kind, classify.PROTECTED, pid)
            self.assertTrue(verdict.reason)


class RedactTest(unittest.TestCase):
    def test_secret_never_shown(self):
        lines = [
            "a.exe --api-key=S3CRET",
            "a.exe --api-key S3CRET",
            'a.exe --password "x S3CRET"',
            'a.exe "--password=x S3CRET"',
            "a.exe --password 'x S3CRET'",
            "a.exe --password = S3CRET",
            "a.exe /Password:S3CRET",
            "a.exe OPENAI_API_KEY=S3CRET",
            'a.exe -H "Authorization: Bearer S3CRET"',
            "a.exe -H Authorization: Bearer S3CRET",
            "a.exe --use-keychain --password S3CRET",
            r'a.exe "{\"apiKey\": \"S3CRET\"}"',
            'bash.exe -c "run --token S3CRET; ls"',
            "a.exe https://user:S3CRET@host/path",
            "a.exe https://S3CRET@host/path",
            "a.exe postgres://user:a/S3CRET@host/db",
            "a.exe https://host/path?access_token=S3CRET",
        ]
        for line in lines:
            shown = redact(line)
            self.assertNotIn("S3CRET", shown, line)
            self.assertIn("***", shown, line)

    def test_ordinary_arguments_stay(self):
        line = r"node.exe C:\app\node_modules\@scope\cli.js --port 3000 https://host/path"
        self.assertEqual(redact(line), line)
        line = r"powershell.exe -ExecutionPolicy Bypass -File C:\app\run.ps1"
        self.assertEqual(redact(line), line)

    def test_long_command_line_does_not_stall(self):
        # 재는 동안 창이 멈추지 않으려면 Windows 최대 길이(32767자)도 바로 끝나야 한다.
        started = time.perf_counter()
        for unit in ("QUJD", "akey", "key ", "a://", "-/-/", "    "):
            redact('a.exe "' + unit * 8000 + '"')
        self.assertLess(time.perf_counter() - started, 3)


class ReportTest(unittest.TestCase):
    def test_unreadable_is_not_zero(self):
        unknown = Proc(10, 1, None, None, None, None)
        scan = collect.Scan(collect.now_us(), 10.0, 5.0, winapi.MemoryStatus(4, 3, 2, 1), [unknown])
        data = report.as_dict(scan, judge(unknown))
        row = data["processes"][0]
        for field in ("name", "cpu_percent", "private_bytes", "started_at", "command_line"):
            self.assertEqual(row[field], "확인 불가", field)
        self.assertEqual(set(data["unreadable"].values()), {1})
        self.assertEqual(report.percent(None), "확인 불가")
        self.assertEqual(report.size(None), "확인 불가")
        self.assertEqual(report.percent(0.0), "0.0%")
        json.dumps(data)


class SelectAllTest(unittest.TestCase):
    def setUp(self):
        self.root = tk.Tk()
        self.root.withdraw()
        self.addCleanup(self.root.destroy)
        with mock.patch.object(ui.App, "start_scan"):
            self.app = ui.App(self.root)
        now = collect.now_us()
        old = now - 60 * MINUTE
        processes = [
            proc(10, created=old),
            proc(11, created=old),
            proc(12, "gjc.exe", created=old, command_line="gjc.exe sdk session-host-internal"),
            proc(13, "bun.exe", created=old, command_line=r"bun.exe C:\\TermWeave-1\\server.ts"),
            proc(14, "gjc.exe", created=old, command_line=None),
            proc(20, "notepad.exe", created=old),
            proc(30, "svchost.exe", created=old),
        ]
        self.app.procs = {p.pid: p for p in processes}
        self.app.verdicts = classify.classify(processes, now, SELF_PID, ME)
        self.app._fill()
        self.app._refresh_buttons()

    def test_only_candidates_in_every_view(self):
        for view in ("전체", classify.CANDIDATE, classify.NORMAL, classify.PROTECTED):
            self.app.filter.set(view)
            self.app._fill()
            self.app.toggle_all()
            self.assertEqual(self.app.checked, {10, 11}, view)
            self.app.toggle_all()
            self.assertEqual(self.app.checked, set(), view)

    def test_marks_heading_and_buttons(self):
        self.app.all_button.invoke()
        self.assertEqual(self.app.table.set("10", "check"), "☑")
        self.assertEqual(self.app.table.set("20", "check"), "☐")
        self.assertIn("☑", self.app.table.heading("check", "text"))
        self.assertFalse(self.app.end_button.instate(["disabled"]))
        self.app.toggle("10")
        self.assertIn("☐", self.app.table.heading("check", "text"))
        self.app.none_button.invoke()
        self.assertEqual(self.app.checked, set())
        self.assertTrue(self.app.end_button.instate(["disabled"]))

    def test_partial_selection_becomes_full_and_keeps_normal(self):
        self.app.toggle("20")
        self.app.toggle("10")
        self.app.toggle_all()
        self.assertEqual(self.app.checked, {10, 11, 20})

    def test_busy_blocks_selection(self):
        self.app.busy = "점검"
        self.app.toggle_all()
        self.assertEqual(self.app.checked, set())

    def test_programs_that_may_be_in_use_are_left_out(self):
        self.app.check_candidates()
        self.assertIn("2개 선택, 3개 제외", self.app.status.get())
        for pid in ("12", "13", "14"):
            self.assertIn("일괄 선택 제외", self.app.table.set(pid, "reason"))
        self.assertEqual(self.app._in_use_warning(), "")
        self.app.toggle("13")
        self.assertIn("TermWeave(PID 13)", self.app._in_use_warning())


class TerminateTest(unittest.TestCase):
    def setUp(self):
        self.child = subprocess.Popen(
            [sys.executable, "-c", "print('ready', flush=True); import time; time.sleep(120)"],
            stdout=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.addCleanup(self._stop)
        self.child.stdout.readline()
        # 시험이 herdr 안에서 돌면 자식도 herdr 의 자손이라 실제 목록으로는 항상 보호된다.
        # 실제로 읽은 자식의 기록 하나만 목록으로 준다.
        self.record = next(p for p in collect.take_snapshot() if p.pid == self.child.pid)
        self.target = terminate.make_target(self.record)

    def _stop(self):
        self.child.kill()
        self.child.wait()
        self.child.stdout.close()

    def _execute(self, target, approve=True, snapshot=None):
        approval = terminate.request_approval([target], lambda _: approve)
        records = [self.record] if snapshot is None else snapshot
        return terminate.execute([target], approval, lambda: records).outcomes[0]

    def _assert_refused(self, outcome, text):
        self.assertFalse(outcome.ok)
        self.assertIn(text, outcome.message)
        self.assertIsNone(self.child.poll(), "거부했는데 자식이 끝났다")

    def test_approved_child_is_terminated(self):
        self.assertEqual(self.target.method, terminate.FORCE)
        outcome = self._execute(self.target)
        self.assertTrue(outcome.ok, outcome.message)
        self.assertEqual(self.child.wait(5), 1)

    def test_start_time_mismatch_is_refused(self):
        other = replace(self.target, created_us=self.target.created_us - 1)
        # 목록까지 같은 값이어도 핸들로 읽은 시작 시각이 다르면 거부해야 한다.
        snapshot = [replace(self.record, created_us=other.created_us)]
        self._assert_refused(self._execute(other, snapshot=snapshot), "시작 시각")

    def test_protected_is_refused(self):
        herdr = Proc(self.record.ppid, 0, "herdr.exe", 0, None, self.record.owner)
        self._assert_refused(self._execute(self.target, snapshot=[herdr, self.record]), "보호 대상")

    def test_unapproved_is_refused(self):
        self._assert_refused(self._execute(self.target, approve=False), "승인되지 않아")

    def test_only_approved_target_is_accepted(self):
        approval = terminate.request_approval([replace(self.target, pid=os.getpid())], lambda _: True)
        outcome = terminate.execute([self.target], approval, lambda: [self.record]).outcomes[0]
        self._assert_refused(outcome, "승인되지 않아")

    def test_changed_window_state_is_refused(self):
        self._assert_refused(self._execute(replace(self.target, method=terminate.CLOSE_WINDOW)), "창 상태")

    def test_window_program_is_only_asked_to_close(self):
        script = (
            "import sys, tkinter as tk; r = tk.Tk();"
            "r.protocol('WM_DELETE_WINDOW', r.destroy if sys.argv[1] == 'close' else (lambda: None));"
            "r.update(); print('ready', flush=True); r.mainloop()"
        )
        for mode, closes in (("close", True), ("stay", False)):
            with self.subTest(mode):
                child = subprocess.Popen(
                    [sys.executable, "-c", script, mode],
                    stdout=subprocess.PIPE,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
                try:
                    child.stdout.readline()
                    record = next(p for p in collect.take_snapshot() if p.pid == child.pid)
                    target = terminate.make_target(record)
                    self.assertEqual(target.method, terminate.CLOSE_WINDOW)
                    outcome = self._execute(target, snapshot=[record])
                    self.assertEqual(outcome.ok, closes, outcome.message)
                    self.assertEqual(child.poll() is not None, closes)
                finally:
                    child.kill()
                    child.wait()
                    child.stdout.close()


if __name__ == "__main__":
    unittest.main()
