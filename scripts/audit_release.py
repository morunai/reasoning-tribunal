"""Heuristic release hygiene audit of THIS project only; never scans parent directories."""

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DIRS = {"src", "tests", "scripts", "examples", "docs", ".github", "dashboard"}
PUBLIC_FILES = {
    "README.md",
    "LICENSE",
    "CONTRIBUTING.md",
    ".env.example",
    ".gitignore",
    "pyproject.toml",
    "uv.lock",
}
LOCAL_ONLY = {
    ".git",
    ".venv",
    ".tribunal",
    ".claude",
    ".DS_Store",
    ".reasoning-tribunal",
    "private",
    ".private",
    ".pytest_cache",
    ".ruff_cache",
    "dist",
    "build",
    "blog.md",
    "blog-images",
}
IMAGE_SUFFIXES = {".jpg", ".png", ".webp"}
MAX_IMAGE_BYTES = 400_000
SKIPPED = (ROOT / "dashboard" / "node_modules", ROOT / "dashboard" / "dist")
PATTERNS = {
    "absolute home path": re.compile(r"/(?:Users|home)/[A-Za-z0-9_.-]+/"),
    "private key": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "credential-shaped value": re.compile(r"\bsk-[A-Za-z0-9_-]{20,}"),
    "email address": re.compile(r"\b[A-Za-z0-9_.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
}


def audit():
    errors = []
    for child in ROOT.iterdir():
        if child.name not in PUBLIC_DIRS | PUBLIC_FILES | LOCAL_ONLY:
            errors.append("Unclassified root entry: " + child.name)
    paths = []
    for name in PUBLIC_DIRS:
        for path in (ROOT / name).rglob("*"):
            if "__pycache__" in path.parts or any(path.is_relative_to(s) for s in SKIPPED):
                continue
            if path.is_symlink():
                errors.append("Public symlink: " + str(path.relative_to(ROOT)))
            elif path.is_file():
                paths.append(path)
    paths += [ROOT / name for name in PUBLIC_FILES if (ROOT / name).exists()]
    for path in paths:
        relative = path.relative_to(ROOT).as_posix()
        if relative.startswith("docs/assets/") and path.suffix in IMAGE_SUFFIXES:
            # Documentation images are binary; bound their size instead of scanning text.
            if path.stat().st_size > MAX_IMAGE_BYTES:
                errors.append("Oversized documentation image: " + relative)
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeError:
            errors.append("Unexpected non-text public file: " + relative)
            continue
        for label, pattern in PATTERNS.items():
            matches = list(pattern.finditer(text))
            if label == "email address":
                # Reserved example domains in synthetic transport fixtures are not identities.
                matches = [
                    m for m in matches if not m.group().endswith((".example", ".invalid", ".test"))
                ]
            if matches:
                errors.append(label + ": " + relative)
        if relative.startswith("examples/") and path.suffix in {".json", ".md", ".yaml", ".yml"}:
            if "synthetic" not in text.lower():
                errors.append("Example lacks synthetic label: " + relative)
    if (ROOT / ".git").exists():
        # Check only this independent repository; no parent history or data is inspected.
        tracked = subprocess.check_output(["git", "-C", str(ROOT), "ls-files", "-z"], text=True)
        for name in tracked.split("\0"):
            if name.startswith((".tribunal/", ".venv/")) or (
                name.startswith(".env") and name != ".env.example"
            ):
                errors.append("Local-only file tracked: " + name)
    if errors:
        raise SystemExit("Release audit failed:\n" + "\n".join(sorted(errors)))
    print(
        f"Release hygiene passed: {len(paths)} public files; all example artifacts labeled synthetic. Manual review remains necessary."
    )


if __name__ == "__main__":
    audit()
