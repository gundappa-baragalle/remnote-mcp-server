#!/usr/bin/env python3
"""Check RemNote markdown/paste text for risky syntax and estimate review load.

Usage:
    python3 check_remnote_text.py draft.md
    python3 check_remnote_text.py draft.md --mcp          # MCP direct-write markdown
    python3 check_remnote_text.py draft.md --strict       # treat WARNING as failure
    python3 check_remnote_text.py - --json < draft.md     # JSON from stdin

MCP direct-write mode allows exact `[[id:<remId>]]` references and `/extra` or
`/hint` child lines (the bridge converts those lines on markdown writes).
Paste mode rejects editor-only tokens and unverified references.
Exit code is 1 when any ERROR is found (or any WARNING with --strict).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path


def read_text(path: str | None) -> str:
    if path and path != "-":
        return Path(path).read_text(encoding="utf-8-sig")
    return sys.stdin.read()


def add_issue(
    issues: list[dict[str, object]],
    severity: str,
    line_number: int,
    message: str,
) -> None:
    issues.append({"severity": severity, "line": line_number, "message": message})


def count_line_cards(line: str) -> tuple[int, int, bool]:
    directions = 0
    clozes = len(re.findall(r"\{\{(?!\[).+?\}\}", line))

    ordered_patterns = (
        (r">-A\)", 0),
        (r">>A\)", 1),
        (r">-1\.", 0),
        (r"<>1\.", 2),
        (r"<<1\.", 1),
        (r">>1\.", 1),
        (r"<><", 2),
        (r"<<<", 1),
        (r">>>", 1),
        (r";;<", 2),
        (r";<", 1),
        (r";-", 0),
        (r";;", 1),
        (r":-", 0),
        (r":<", 1),
        (r":>", 1),
        (r"::", 2),
        (r">-", 0),
        (r"<>|><", 2),
        (r"<<", 1),
        (r">>|==", 1),
    )

    matched = False
    for pattern, value in ordered_patterns:
        if re.search(pattern, line):
            directions = value
            matched = True
            break

    return directions, clozes, directions > 0 or clozes > 0


def analyze(text: str, mcp_mode: bool = False) -> dict[str, object]:
    lines = text.splitlines()
    issues: list[dict[str, object]] = []
    producing_rems = 0
    directions = 0
    clozes = 0

    for index, line in enumerate(lines):
        line_number = index + 1
        stripped = line.strip()

        if "\t" in line[: len(line) - len(line.lstrip())]:
            add_issue(
                issues,
                "ERROR",
                line_number,
                "Indentation contains tabs; use a consistent number of spaces.",
            )

        # Editor-command lines: /hint and /extra are converted by the bridge
        # on MCP markdown writes; /ecd is not converted.
        content = re.sub(r"^\s*(?:[-*]\s*)?", "", line)
        command_match = re.match(r"/(hint|extra|ecd)\b", content, flags=re.IGNORECASE)
        if command_match:
            command = command_match.group(1).lower()
            if mcp_mode:
                if command == "ecd":
                    add_issue(
                        issues,
                        "WARNING",
                        line_number,
                        "/ecd is an editor command; in MCP markdown writes use a /extra child line "
                        "(converted to Extra Card Detail) or remnote_set_rem_features.",
                    )
            elif command == "extra":
                add_issue(
                    issues,
                    "ERROR",
                    line_number,
                    "/extra is an editor command, not paste-import syntax; in paste mode use "
                    "#[[Extra Card Detail]]. Only the MCP markdown write path converts /extra child lines.",
                )
            else:
                add_issue(
                    issues,
                    "ERROR",
                    line_number,
                    f"/{command} is a RemNote editor command, not paste-import syntax; use the "
                    "RemNote editor or the MCP markdown write path (which converts /hint and /extra child lines).",
                )

        reference_check = line.replace("#[[Extra Card Detail]]", "")
        if mcp_mode:
            reference_check = re.sub(r"\[\[id:[^\]\s]+\]\]", "", reference_check)
        if "[[" in reference_check or "]]" in reference_check:
            message = (
                "MCP direct writes only resolve exact [[id:<remId>]] references; "
                "[[Name]] does not link to an existing Rem."
                if mcp_mode
                else "Plain-text paste does not guarantee [[Name]] resolves to an existing Rem reference."
            )
            add_issue(issues, "ERROR", line_number, message)

        if "{{[[" in line:
            add_issue(
                issues,
                "ERROR",
                line_number,
                "{{[[...]]}} is not Portal paste syntax and may be interpreted as a Cloze.",
            )

        for token, replacement in (("::-", ":-"), ("=-", ">-"), (";<>", ";;<")):
            if token in line:
                add_issue(
                    issues,
                    "ERROR",
                    line_number,
                    f"Unreliable text-import delimiter {token}; usually use {replacement} here.",
                )

        if re.search(
            r"(?:;>>|:<<|;;>|;<<|::1\.|:-1\.|;;<1\.|;-1\.|:-A\)|;-A\))",
            line,
        ):
            add_issue(
                issues,
                "WARNING",
                line_number,
                "Advanced Concept/Descriptor separator detected; official docs are inconsistent here — "
                "prefer Basic cards under a normal Concept.",
            )

        if re.search(r"^\s*~[^;\n]+;(?:;<?|<|-)", line):
            add_issue(
                issues,
                "WARNING",
                line_number,
                "A leading ~ does not create a Universal Descriptor; confirm this is an intentional plain Descriptor.",
            )

        if re.search(r"(?:^|\s)#(?!\[\[Extra Card Detail\]\])[^\s#]+", line):
            add_issue(
                issues,
                "WARNING",
                line_number,
                "Plain #tag has no official text-paste parsing guarantee; add the Tag manually after import "
                "(in MCP writes use exact tagRemIds).",
            )

        if "```" in line:
            add_issue(
                issues,
                "WARNING",
                line_number,
                "Markdown code-fence card behavior is not guaranteed by the text-import docs; verify structure after import.",
            )

        for match in re.finditer(r"(?<!\$)\$[^$\n]+\$(?!\$)", line):
            before = line[match.start() - 1] if match.start() > 0 else ""
            after = line[match.end()] if match.end() < len(line) else ""
            if not before.isspace() or not after.isspace():
                add_issue(
                    issues,
                    "WARNING",
                    line_number,
                    "Single-dollar inline math needs spaces before and after; use $$...$$ at line ends.",
                )

        line_directions, line_clozes, produces_cards = count_line_cards(line)
        directions += line_directions
        clozes += line_clozes
        if produces_cards:
            producing_rems += 1

        if stripped.endswith(">>>"):
            parent_indent = len(line) - len(line.lstrip(" "))
            next_index = index + 1
            while next_index < len(lines) and not lines[next_index].strip():
                next_index += 1
            if next_index < len(lines):
                child = lines[next_index]
                child_indent = len(child) - len(child.lstrip(" "))
                child_text = child.strip()
                if child_indent > parent_indent and re.match(r"(?:-\s*)?\d+\.\s+", child_text):
                    add_issue(
                        issues,
                        "WARNING",
                        line_number,
                        "Parent uses >>> but its children are numbered; for ordered testing change the parent to >>1..",
                    )

        if re.search(r"(?:>>|<<|<>)1\.$", stripped):
            parent_indent = len(line) - len(line.lstrip(" "))
            next_index = index + 1
            while next_index < len(lines) and not lines[next_index].strip():
                next_index += 1
            if next_index < len(lines):
                child = lines[next_index]
                child_indent = len(child) - len(child.lstrip(" "))
                child_text = child.strip()
                if child_indent > parent_indent and re.match(r"(?:-\s*)?\d+\.\s+", child_text):
                    add_issue(
                        issues,
                        "WARNING",
                        line_number,
                        "List card children are already numbered; RemNote numbers them automatically on import, "
                        "so manual numbers will be duplicated.",
                    )

        if re.search(r"(?:>>>|<<<|<><|>>1\.|<<1\.|<>1\.|>>A\))$", stripped):
            parent_indent = len(line) - len(line.lstrip(" "))
            next_index = index + 1
            while next_index < len(lines) and not lines[next_index].strip():
                next_index += 1
            if next_index >= len(lines):
                add_issue(
                    issues,
                    "ERROR",
                    line_number,
                    "Multi-line, list, or multiple-choice card has no indented children.",
                )
            else:
                child = lines[next_index]
                child_indent = len(child) - len(child.lstrip(" "))
                if child_indent <= parent_indent:
                    add_issue(
                        issues,
                        "ERROR",
                        line_number,
                        "The first child of a multi-line, list, or multiple-choice card must be indented under the parent.",
                    )

    return {
        "producing_rems": producing_rems,
        "review_directions": directions,
        "cloze_occlusions": clozes,
        "initial_reviews_total": directions + clozes,
        "issues": issues,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Check RemNote paste/markdown text for high-risk syntax and estimate initial review directions."
    )
    parser.add_argument(
        "path",
        nargs="?",
        help="UTF-8 text file; omit or pass - to read stdin",
    )
    parser.add_argument("--json", action="store_true", dest="as_json")
    parser.add_argument(
        "--mcp",
        action="store_true",
        dest="mcp_mode",
        help="MCP direct-write mode: allows [[id:<remId>]] and /extra + /hint child lines; still flags /ecd",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Treat WARNING as a non-zero exit status as well",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    result = analyze(read_text(args.path), mcp_mode=args.mcp_mode)
    issues = result["issues"]

    if args.as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"Card-producing Rems: {result['producing_rems']}")
        print(f"Card directions: {result['review_directions']}")
        print(f"Cloze occlusions: {result['cloze_occlusions']}")
        print(f"Initial review directions/occlusions total: {result['initial_reviews_total']}")
        if issues:
            for issue in issues:
                print(f"{issue['severity']} L{issue['line']}: {issue['message']}")
        else:
            print("No high-risk text-import syntax found.")

    has_error = any(issue["severity"] == "ERROR" for issue in issues)
    has_warning = any(issue["severity"] == "WARNING" for issue in issues)
    if has_error or (args.strict and has_warning):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
