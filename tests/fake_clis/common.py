"""Shared by the fake CLIs. The model name selects the behaviour; HOME holds the record."""

import json
import os
import subprocess
import sys
import time
from pathlib import Path

HOME = Path(os.environ["HOME"])


def misbehave(what):
    """Hang or fail while being probed, when a file in HOME asks for it."""
    with (HOME / "probes").open("a") as log:
        log.write(what + "\n")
    if (HOME / "hang-probe").exists():
        (HOME / "pid").write_text(str(os.getpid()))
        time.sleep(600)
    if (HOME / "fail-probe").exists():
        sys.exit(1)


def print_help(options):
    misbehave("help")
    omitted = HOME / "omit-flag"
    skip = omitted.read_text().split() if omitted.exists() else []
    print("Usage: fake [options]\n\nOptions:")
    for option in options.split():
        if option not in skip:
            print(f"  {option} <value>    Fake option")
        else:
            # A removed flag that prose still mentions, at every indentation.
            print(f"  {option} was removed in 3.0")
            print(f"    {option} is implied by another option")
            print(f"  {option}, which is gone, had no replacement")
            print(f"                                        {option}  <value> wrapped mention")


def option(name, default=None):
    argv = sys.argv
    return argv[argv.index(name) + 1] if name in argv else default


def begin():
    text = sys.stdin.read()
    files = {}
    for arg in sys.argv[1:]:
        path = arg.partition("=")[2].strip('"') or arg
        if path.startswith("/") and os.path.isfile(path):
            files[path] = Path(path).read_text()
    record = {
        "argv": sys.argv[1:],
        "env": dict(os.environ),
        "cwd": os.getcwd(),
        "listing": os.listdir("."),
        "stdin": text,
        "files": files,
    }
    settings = os.environ.get("GEMINI_CLI_SYSTEM_SETTINGS_PATH")
    if settings:
        record["settings"] = json.loads(Path(settings).read_text())
    (HOME / "record.json").write_text(json.dumps(record))
    mode = option("--model", "").removeprefix("claude-")
    if mode == "hang":
        (HOME / "pid").write_text(str(os.getpid()))
        time.sleep(600)
    if mode in {"grandchild", "grandchild-hang"}:
        # Inherits stdout and stderr, so the pipes stay open after this process is gone.
        child = subprocess.Popen(
            [
                sys.executable,
                "-c",
                "import signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); time.sleep(600)",
            ]
        )
        (HOME / "pid").write_text(str(child.pid))
        if mode == "grandchild-hang":
            time.sleep(600)
    if mode == "garbage":
        print("%% this is not an envelope %%")
        sys.exit(0)
    if mode == "crash":
        print("private-stderr-detail", file=sys.stderr)
        sys.exit(3)
    if mode == "flood":
        while True:
            sys.stdout.write("x" * 65536)
    return mode


def emit_extra():
    """Print whatever raw lines the test left in HOME, in the middle of a good reply."""
    extra = HOME / "extra-output"
    if extra.exists():
        sys.stdout.write(extra.read_text())


def emit(*events):
    for event in events:
        # Unescaped, as the real CLIs write it: U+2028 stays a raw character inside a string.
        print(json.dumps(event, ensure_ascii=False))
    sys.stdout.flush()
