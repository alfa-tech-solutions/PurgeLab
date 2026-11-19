"""Commit-msg hook: prefixes the commit message with the ticket id found in the branch name.

A branch named ``fb-purge-12-add-gas-lift`` makes the message ``Add gas lift`` become
``[PURGE-12]: Add gas lift``. The ticket number is the GitHub issue number. Branches without a
ticket id (e.g. ``main``) and messages that already carry the prefix are left unchanged.

Installed by ``npm run setup`` through pre-commit (see ``.pre-commit-config.yaml``).
"""

import re
import subprocess
import sys
from pathlib import Path

TICKET_PATTERN = re.compile(r"(?i)\b(PURGE)-(\d+)")


def current_branch() -> str:
    """Returns the name of the checked-out git branch.

    Returns:
        The branch name, or an empty string when it cannot be read (e.g. detached HEAD).
        Works also on a new branch that has no commits yet.
    """
    result = subprocess.run(
        ["git", "symbolic-ref", "--short", "-q", "HEAD"],
        capture_output=True,
        text=True,
        check=False,
    )
    return result.stdout.strip()


def ticket_from_branch(branch: str) -> str | None:
    """Extracts the ticket id from a branch name.

    Args:
        branch: Branch name, e.g. ``fb-purge-12-add-gas-lift``.

    Returns:
        The ticket id in upper case, e.g. ``PURGE-12``, or None when the name has none.
    """
    match = TICKET_PATTERN.search(branch)
    if match is None:
        return None
    return f"{match.group(1).upper()}-{match.group(2)}"


def prefix_message(message: str, ticket: str) -> str:
    """Adds the ticket prefix to a commit message, unless it already has one.

    Args:
        message: Commit message as written by the user.
        ticket: Ticket id, e.g. ``PURGE-12``.

    Returns:
        The message starting with ``[PURGE-12]: ``.
    """
    if TICKET_PATTERN.search(message.split("\n", 1)[0]):
        return message
    return f"[{ticket}]: {message}"


def main(argv: list[str]) -> int:
    """Rewrites the commit message file passed by git.

    Args:
        argv: Command-line arguments; the first is the path of the commit message file.

    Returns:
        Exit code 0; the hook never blocks a commit.
    """
    message_file = Path(argv[0])
    ticket = ticket_from_branch(current_branch())
    if ticket is None:
        return 0
    message = message_file.read_text(encoding="utf-8")
    message_file.write_text(prefix_message(message, ticket), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
