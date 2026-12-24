"""tkinter 화면. 점검과 종료는 작업 스레드에서 돌리고 결과만 화면 스레드로 받는다."""

import os
import queue
import threading
import tkinter as tk
from tkinter import font as tkfont
from tkinter import messagebox, ttk

from . import classify, collect, report, terminate, winapi

_COLUMNS = (
    # 이름, 제목, 너비, 정렬
    ("check", "☐ 선택", 70, "center"),
    ("kind", "분류", 80, "center"),
    ("name", "이름", 180, "w"),
    ("pid", "PID", 70, "e"),
    ("ppid", "부모 PID", 75, "e"),
    ("cpu", "CPU(10초)", 85, "e"),
    ("memory", "전용 메모리", 100, "e"),
    ("started", "시작 시각", 150, "center"),
    ("reason", "근거", 620, "w"),
    ("command", "명령줄", 700, "w"),
)
_KIND_ORDER = {classify.CANDIDATE: 0, classify.NORMAL: 1, classify.PROTECTED: 2}
_ALL = "전체"
_POLL_MS = 100
# 부모가 없어도 쓰는 중일 수 있어 한꺼번에 고르지 않는다. 한 줄씩은 고를 수 있다.
_IN_USE = (("session-host-internal", "GJC 세션"), ("termweave", "TermWeave"))


def hold_reason(proc):
    if proc.command_line is None:
        return "명령줄 확인 불가"
    line = proc.command_line.lower()
    return next((label for mark, label in _IN_USE if mark in line), None)


class ApprovalDialog(tk.Toplevel):
    """PID, 이름, 메모리를 보여 주고 승인을 받는다. 닫거나 Esc 를 누르면 취소다."""

    def __init__(self, parent, targets, warning=""):
        super().__init__(parent)
        self.approved = False
        self.title("종료 확인")
        self.transient(parent)
        ttk.Label(self, text=f"아래 {len(targets)}개 프로세스를 종료합니다.", padding=(12, 12, 12, 4)).pack(anchor="w")

        frame = ttk.Frame(self, padding=(12, 0))
        frame.pack(fill="both", expand=True)
        columns = (("pid", "PID", 80), ("name", "이름", 220), ("memory", "전용 메모리", 110), ("method", "방식", 100))
        table = ttk.Treeview(
            frame, columns=[c[0] for c in columns], show="headings", height=min(len(targets), 12), selectmode="none"
        )
        for key, title, width in columns:
            table.heading(key, text=title)
            table.column(key, width=width, anchor="w")
        for target in targets:
            table.insert(
                "", "end", values=(target.pid, target.name, report.size(target.private_bytes), target.method)
            )
        scroll = ttk.Scrollbar(frame, command=table.yview)
        table.configure(yscrollcommand=scroll.set)
        scroll.pack(side="right", fill="y")
        table.pack(side="left", fill="both", expand=True)

        notes = [warning] if warning else []
        notes.append("자손 프로세스는 함께 종료하지 않습니다.")
        if any(target.method == terminate.CLOSE_WINDOW for target in targets):
            notes.append(f"닫기 요청: {terminate.WAIT_SECONDS}초 안에 닫히지 않으면 그대로 둡니다.")
        if any(target.method == terminate.FORCE for target in targets):
            notes.append("강제 종료: 창이 없어 바로 종료합니다. 저장하지 않은 작업을 잃을 수 있습니다.")
        ttk.Label(self, text="\n".join(notes), padding=12, foreground="#a01818").pack(anchor="w")

        buttons = ttk.Frame(self, padding=(12, 0, 12, 12))
        buttons.pack(fill="x")
        cancel = ttk.Button(buttons, text="취소", command=self.destroy)
        cancel.pack(side="right")
        ttk.Button(buttons, text="종료 승인", command=self._approve).pack(side="right", padx=8)
        self.bind("<Escape>", lambda _: self.destroy())
        cancel.focus_set()
        self.grab_set()

    def _approve(self):
        self.approved = True
        self.destroy()

    @classmethod
    def ask(cls, parent, targets, warning=""):
        dialog = cls(parent, targets, warning)
        parent.wait_window(dialog)
        return dialog.approved


class App:
    def __init__(self, root):
        self.root = root
        self.events = queue.Queue()
        self.busy = None
        self.procs = {}
        self.verdicts = {}
        self.checked = set()
        self.sort_key = None
        self.sort_reverse = False
        self._build()
        root.protocol("WM_DELETE_WINDOW", self._close)
        root.after(_POLL_MS, self._poll)
        self.start_scan()

    def _build(self):
        self.root.title("wstidy - CPU와 메모리 점검")
        self.root.geometry("1400x800")
        line = tkfont.nametofont("TkDefaultFont").metrics("linespace")
        ttk.Style().configure("Treeview", rowheight=line + 6)

        top = ttk.Frame(self.root, padding=8)
        top.pack(fill="x")
        self.scan_button = ttk.Button(top, text="다시 점검", command=self.start_scan)
        self.scan_button.pack(side="left")
        self.all_button = ttk.Button(top, text="정리 후보 모두 선택", command=self.check_candidates)
        self.all_button.pack(side="left", padx=(8, 0))
        self.none_button = ttk.Button(top, text="모두 해제", command=self.uncheck_all)
        self.none_button.pack(side="left", padx=(8, 0))
        self.end_button = ttk.Button(top, text="선택한 프로세스 종료...", command=self.end_checked)
        self.end_button.pack(side="left", padx=8)
        ttk.Label(top, text="보기").pack(side="left", padx=(16, 4))
        self.filter = tk.StringVar(value=_ALL)
        kinds = (_ALL, classify.CANDIDATE, classify.NORMAL, classify.PROTECTED)
        box = ttk.Combobox(top, textvariable=self.filter, values=kinds, state="readonly", width=10)
        box.pack(side="left")
        box.bind("<<ComboboxSelected>>", lambda _: self._fill())
        self.status = tk.StringVar()
        ttk.Label(top, textvariable=self.status).pack(side="left", padx=16)

        self.summary = tk.StringVar(value="점검 전입니다.")
        ttk.Label(self.root, textvariable=self.summary, padding=(8, 0, 8, 8)).pack(fill="x")

        self.output = tk.Text(self.root, height=9, wrap="word", state="disabled", padx=8, pady=6)
        self.output.pack(side="bottom", fill="x")

        frame = ttk.Frame(self.root)
        frame.pack(fill="both", expand=True)
        self.table = ttk.Treeview(frame, columns=[c[0] for c in _COLUMNS], show="headings", selectmode="browse")
        for key, title, width, anchor in _COLUMNS:
            self.table.heading(key, text=title, command=lambda key=key: self._sort_by(key))
            self.table.column(key, width=width, anchor=anchor, stretch=False)
        self.table.heading("check", command=self.toggle_all)
        self.table.tag_configure(classify.PROTECTED, foreground="#808080")
        self.table.tag_configure(classify.CANDIDATE, background="#fff3cd")
        vertical = ttk.Scrollbar(frame, command=self.table.yview)
        horizontal = ttk.Scrollbar(frame, orient="horizontal", command=self.table.xview)
        self.table.configure(yscrollcommand=vertical.set, xscrollcommand=horizontal.set)
        vertical.pack(side="right", fill="y")
        horizontal.pack(side="bottom", fill="x")
        self.table.pack(fill="both", expand=True)
        self.table.bind("<Button-1>", self._click)
        self.table.bind("<space>", lambda _: self.toggle(self.table.focus()))
        self.table.bind("<<TreeviewSelect>>", lambda _: self._show_detail())

    # 작업 스레드

    def _run(self, label, work, done):
        self.busy = label
        self.status.set(label)
        self._refresh_buttons()

        def body():
            try:
                self.events.put((done, work()))
            except Exception as error:  # 작업 스레드의 실패를 화면에 알린다.
                self.events.put((self._failed, error))

        threading.Thread(target=body, daemon=True).start()

    def _poll(self):
        while not self.events.empty():
            handler, value = self.events.get()
            handler(value)
        self.root.after(_POLL_MS, self._poll)

    def _finish(self, message):
        self.busy = None
        self.status.set(message)
        self._refresh_buttons()

    def _failed(self, error):
        self._finish("작업에 실패했습니다.")
        self._write(f"작업에 실패했습니다: {error}")

    def _close(self):
        if self.busy == "종료하는 중입니다.":
            messagebox.showinfo("wstidy", "종료 작업이 끝난 뒤에 닫아 주세요.", parent=self.root)
            return
        self.root.destroy()

    # 점검

    def start_scan(self):
        if self.busy:
            return
        notify = (self.status.set, f"{collect.MEASURE_SECONDS}초 동안 CPU 사용량을 재는 중입니다.")

        def work():
            scan = collect.scan(on_measure=lambda: self.events.put(notify))
            return scan, classify.classify(scan.processes, scan.scanned_us, os.getpid(), winapi.own_sid())

        self._run("프로세스 목록을 읽는 중입니다.", work, self._show_scan)

    def _show_scan(self, value):
        scan, self.verdicts = value
        self.procs = {proc.pid: proc for proc in scan.processes}
        self.checked.clear()
        counts = report.as_dict(scan, self.verdicts)["counts"]
        memory = scan.memory
        self.summary.set(
            f"전체 CPU {report.percent(scan.cpu_percent)}   |   "
            f"물리 메모리 {report.size(memory.physical_used)} / {report.size(memory.physical_total)}   |   "
            f"커밋 {report.size(memory.commit_used)} / {report.size(memory.commit_limit)}   |   "
            f"프로세스 {counts['total']}개 (정리 후보 {counts[classify.CANDIDATE]}, "
            f"일반 {counts[classify.NORMAL]}, 보호 {counts[classify.PROTECTED]})"
        )
        self._fill()
        self._finish(f"{report.moment(scan.scanned_us)} 점검 완료")

    # 표

    def _row(self, proc):
        verdict = self.verdicts[proc.pid]
        if verdict.kind == classify.PROTECTED:
            check = "-"
        else:
            check = "☑" if proc.pid in self.checked else "☐"
        return (
            check,
            verdict.kind,
            report.known(proc.name),
            proc.pid,
            proc.ppid,
            report.percent(proc.cpu_percent),
            report.size(proc.private_bytes),
            report.moment(proc.created_us),
            self._reason(proc),
            " ".join(report.known(proc.command_line).split()),
        )

    def _reason(self, proc):
        verdict = self.verdicts[proc.pid]
        hold = hold_reason(proc) if verdict.kind == classify.CANDIDATE else None
        return f"[일괄 선택 제외: {hold}] {verdict.reason}" if hold else verdict.reason

    def _ordered(self):
        procs = list(self.procs.values())
        if self.sort_key is None:
            procs.sort(key=lambda p: (_KIND_ORDER[self.verdicts[p.pid].kind], -(p.private_bytes or 0)))
            return procs
        value = {
            "kind": lambda p: _KIND_ORDER[self.verdicts[p.pid].kind],
            "name": lambda p: p.name and p.name.lower(),
            "pid": lambda p: p.pid,
            "ppid": lambda p: p.ppid,
            "cpu": lambda p: p.cpu_percent,
            "memory": lambda p: p.private_bytes,
            "started": lambda p: p.created_us,
            "reason": lambda p: self.verdicts[p.pid].reason,
            "command": lambda p: p.command_line,
        }[self.sort_key]
        # 확인 불가는 정렬 방향과 관계없이 맨 뒤에 둔다.
        readable = sorted((p for p in procs if value(p) is not None), key=value, reverse=self.sort_reverse)
        return readable + [p for p in procs if value(p) is None]

    def _fill(self):
        self.table.delete(*self.table.get_children())
        for proc in self._ordered():
            kind = self.verdicts[proc.pid].kind
            if self.filter.get() in (_ALL, kind):
                self.table.insert("", "end", iid=str(proc.pid), values=self._row(proc), tags=(kind,))

    def _sort_by(self, key):
        if self.sort_key == key:
            self.sort_reverse = not self.sort_reverse
        else:
            self.sort_key, self.sort_reverse = key, key in ("cpu", "memory")
        self._fill()

    def _click(self, event):
        if self.table.identify_region(event.x, event.y) == "cell" and self.table.identify_column(event.x) == "#1":
            self.toggle(self.table.identify_row(event.y))

    def toggle(self, item):
        if self.busy or not item:
            return
        pid = int(item)
        if self.verdicts[pid].kind == classify.PROTECTED:
            self.status.set(f"PID {pid} 는 선택할 수 없습니다. {self.verdicts[pid].reason}")
            return
        self.checked ^= {pid}
        self.table.item(item, values=self._row(self.procs[pid]))
        self._selection_changed()

    def _candidates(self):
        return {pid for pid in self.procs if self.verdicts[pid].kind == classify.CANDIDATE}

    def _batch(self):
        return {pid for pid in self._candidates() if hold_reason(self.procs[pid]) is None}

    def check_candidates(self):
        """쓰는 중일 수 있는 것을 뺀 정리 후보만 고른다. 나머지는 하나씩만 고를 수 있다."""
        if self.busy:
            return
        self.checked |= self._batch()
        self._redraw_checks()
        skipped = len(self._candidates() - self.checked)
        if skipped:
            self.status.set(f"{len(self.checked)}개 선택, {skipped}개 제외. 제외한 이유는 근거 열에 있습니다.")

    def uncheck_all(self):
        if self.busy:
            return
        self.checked.clear()
        self._redraw_checks()

    def toggle_all(self):
        batch = self._batch()
        if batch and batch <= self.checked:
            self.uncheck_all()
        else:
            self.check_candidates()

    def _redraw_checks(self):
        for item in self.table.get_children():
            self.table.item(item, values=self._row(self.procs[int(item)]))
        self._selection_changed()

    def _selection_changed(self):
        self.status.set(f"{len(self.checked)}개 선택")
        self._refresh_buttons()

    def _refresh_buttons(self):
        self.scan_button.state(["disabled" if self.busy else "!disabled"])
        batch = self._batch()
        self.table.heading("check", text="☑ 선택" if batch and batch <= self.checked else "☐ 선택")
        self.all_button.state(["!disabled" if batch - self.checked and not self.busy else "disabled"])
        self.none_button.state(["!disabled" if self.checked and not self.busy else "disabled"])
        self.end_button.state(["!disabled" if self.checked and not self.busy else "disabled"])

    def _show_detail(self):
        selection = self.table.selection()
        if selection and not self.busy:
            proc = self.procs[int(selection[0])]
            self._write(
                f"{report.known(proc.name)} (PID {proc.pid})\n"
                f"분류: {self.verdicts[proc.pid].kind}. {self.verdicts[proc.pid].reason}\n"
                f"명령줄: {report.known(proc.command_line)}"
            )

    def _write(self, text):
        self.output.configure(state="normal")
        self.output.delete("1.0", "end")
        self.output.insert("1.0", text)
        self.output.configure(state="disabled")

    # 종료

    def end_checked(self):
        if self.busy or not self.checked:
            return
        targets = [terminate.make_target(self.procs[pid]) for pid in sorted(self.checked)]
        approval = terminate.request_approval(
            targets, lambda items: ApprovalDialog.ask(self.root, items, self._in_use_warning())
        )
        if approval is None:
            self.status.set("취소했습니다. 종료한 프로세스가 없습니다.")
            return
        self._run("종료하는 중입니다.", lambda: terminate.execute(targets, approval), self._show_result)

    def _in_use_warning(self):
        held = [(pid, hold_reason(self.procs[pid])) for pid in sorted(self.checked)]
        names = ", ".join(f"{label}(PID {pid})" for pid, label in held if label)
        return f"주의: 쓰는 중일 수 있는 프로그램이 들어 있습니다. {names}" if names else ""

    def _show_result(self, result):
        def change(label, before, after):
            return f"{label}: {report.size(before)} -> {report.size(after)} (변화 {report.size(after - before)})"

        succeeded = sum(outcome.ok for outcome in result.outcomes)
        lines = [
            f"성공 {succeeded}개, 실패 {len(result.outcomes) - succeeded}개",
            change("물리 메모리 사용", result.before.physical_used, result.after.physical_used),
            change("커밋 사용", result.before.commit_used, result.after.commit_used),
        ]
        for outcome in result.outcomes:
            mark = "성공" if outcome.ok else "실패"
            lines.append(f"[{mark}] {outcome.target.name} (PID {outcome.target.pid}): {outcome.message}")
            if outcome.ok:
                self.procs.pop(outcome.target.pid)
        self.checked.clear()
        self._fill()
        self._write("\n".join(lines))
        self._finish("종료 작업을 마쳤습니다. 표를 새로 고치려면 다시 점검을 누르세요.")


def run():
    winapi.enable_dpi_awareness()
    root = tk.Tk()
    App(root)
    root.mainloop()
