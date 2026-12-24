import argparse
import json
import os
import sys

from . import classify, collect, report, winapi


def main():
    parser = argparse.ArgumentParser(prog="wstidy", description="CPU와 메모리 점유 점검")
    parser.add_argument("--scan", action="store_true", help="창 없이 점검만 하고 JSON 을 표준 출력에 쓴다")
    if parser.parse_args().scan:
        scan = collect.scan()
        verdicts = classify.classify(scan.processes, scan.scanned_us, os.getpid(), winapi.own_sid())
        sys.stdout.reconfigure(encoding="utf-8")
        json.dump(report.as_dict(scan, verdicts), sys.stdout, ensure_ascii=False, indent=2)
        print()
        return
    from .ui import run

    run()


if __name__ == "__main__":
    main()
