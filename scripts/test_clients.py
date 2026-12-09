"""Run the existing Android and web test suites from one command.

Usage: python scripts/test_clients.py
"""

from pathlib import Path
import os
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]


def run(label: str, command: list[str], directory: Path) -> bool:
    print(f"\n== {label} ==", flush=True)
    result = subprocess.run(command, cwd=directory, check=False)
    return result.returncode == 0


def main() -> int:
    gradle = ROOT / "android" / ("gradlew.bat" if os.name == "nt" else "gradlew")
    package_manager = shutil.which("npm.cmd" if os.name == "nt" else "npm") or shutil.which("pnpm.cmd" if os.name == "nt" else "pnpm")
    if not gradle.exists() or package_manager is None:
        print("Нужны Android Gradle wrapper и Node.js/npm или pnpm в PATH", file=sys.stderr)
        return 2
    checks = [
        ("Android unit tests", [str(gradle), ":app:testDebugUnitTest", "--no-daemon"], ROOT / "android"),
        ("Web tests", [package_manager, "test"], ROOT / "web"),
        ("Web typecheck and build", [package_manager, "run", "build"], ROOT / "web"),
    ]
    failures = [label for label, command, directory in checks if not run(label, command, directory)]
    if failures:
        print("Не прошли: " + ", ".join(failures), file=sys.stderr)
        return 1
    print("Android и сайт: проверки пройдены")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
