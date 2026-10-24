#!/usr/bin/env python3
"""layer 1 of the graph, one node per folder, file and top-level function, and a
`contains` edge from each folder to every folder and file directly inside it, and from each
.ts/.tsx file to the functions it declares.
"""
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

IGNORED = {"node_modules", ".git", ".expo", "dist", "web-build", "__pycache__", ".DS_Store"}
BUCKETED_EXTS = {".ts", ".tsx"}
PARSED_EXTS = {".ts", ".tsx"}

# Folders are coloured by depth and files by extension, as in the tree diagram.
FOLDER_FILLS = ["#eef2ff", "#ecfdf5", "#fff7ed", "#fdf2f8", "#f0f9ff"]
FOLDER_STROKES = ["#6366f1", "#10b981", "#f97316", "#ec4899", "#0ea5e9"]
FILE_FILLS = {
    ".ts": "#dbeafe", ".tsx": "#bacbe3", ".json": "#fef9c3",
    ".md": "#e5e7eb", ".png": "#fce7f3", ".py": "#dcfce7",
}
DEFAULT_FILE_FILL = "#f3f4f6"
SYMBOL_STYLES = {  # kind -> (fill, stroke)
    "function": ("#ffffff", "#2563eb"),
    "component": ("#ffffff", "#db2777"),
}


@dataclass
class Node:
    id: str
    label: str
    kind: str  # "repository", "directory", "file", "function" or "component"
    depth: int
    ext: str = ""
    line: int = 0  # 1-based declaration line, for functions and components


@dataclass
class Edge:
    kind: str
    source: str
    target: str

    @property
    def id(self) -> str:
        return f"{self.kind}:{self.source}->{self.target}"


def mask_code(src: str) -> str:
    """Blank out comments, strings and template literals, keeping every newline, so that the
    braces left over are real code braces and offsets still map to the same lines.

    Quoted strings stop at a newline, so a stray apostrophe in JSX text spoils one line at most.
    Regex literals are not handled. Nothing in the toy app needs them.
    """
    out = list(src)
    i, n = 0, len(src)
    template_depths: list[int] = []  # brace depth at each open `${`, innermost last
    depth = 0

    def blank(a: int, b: int) -> None:
        for k in range(a, b):
            if out[k] != "\n":
                out[k] = " "

    def skip_template(start: int) -> int:
        """Blank a template literal's text from `start` up to its closing backtick or a `${`."""
        k = start
        while k < n:
            if src[k] == "\\":
                k += 2
            elif src[k] == "`":
                blank(start, k + 1)
                return k + 1
            elif src.startswith("${", k):
                blank(start, k + 2)
                template_depths.append(depth)
                return k + 2
            else:
                k += 1
        blank(start, n)
        return n

    while i < n:
        c = src[i]
        if src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j == -1 else j
            blank(i, j)
            i = j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j == -1 else j + 2
            blank(i, j)
            i = j
        elif c in "'\"":
            j = i + 1
            while j < n and src[j] not in (c, "\n"):
                j += 2 if src[j] == "\\" else 1
            j = min(j + 1, n) if j < n and src[j] == c else j
            blank(i, j)
            i = j
        elif c == "`":
            i = skip_template(i)
        elif c == "{":
            depth += 1
            i += 1
        elif c == "}":
            if template_depths and template_depths[-1] == depth:
                template_depths.pop()
                i = skip_template(i)  # resume the template's text after `}`
            else:
                depth -= 1
                i += 1
        else:
            i += 1
    return "".join(out)


# `function name(`, optionally exported, default and async.
FUNCTION_DECL = re.compile(r"(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)")
# `const name = (...) =>`, `const name = async x =>` or `const name = function`.
ARROW_DECL = re.compile(
    r"(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?"
    r"(?:function\b|(?:<[^>]*>\s*)?\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)"
)


def parse_functions(path: Path) -> list[tuple[str, str, int]]:
    """Return (name, kind, line) for each top-level named function in a .ts/.tsx file.
    Only declarations at brace depth 0 count, so local helpers and callbacks are left out, as in
    the encoder spec's v0. Any other kind of file has no functions to find, so it gives [].
    """
    if path.suffix not in PARSED_EXTS:
        return []
    masked = mask_code(path.read_text(encoding="utf-8"))
    found: list[tuple[str, str, int]] = []
    depth = 0
    line = 1
    line_start = True
    for i, c in enumerate(masked):
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
        elif c == "\n":
            line += 1
            line_start = True
            continue
        elif line_start and depth == 0 and not c.isspace():
            rest = masked[i:]
            m = FUNCTION_DECL.match(rest) or ARROW_DECL.match(rest)
            if m:
                name = m.group(1)
                kind = "component" if path.suffix == ".tsx" and name[0].isupper() else "function"
                found.append((name, kind, line))
        if not c.isspace():
            line_start = False
    return found


def build(root: Path, functions: bool = True) -> tuple[list[Node], list[Edge]]:
    """Walk `root` and return its folders, files and (optionally) top-level functions as nodes"""
    nodes: list[Node] = []
    edges: list[Edge] = []

    def visit(path: Path, rel: str, depth: int) -> str:
        if rel == "":
            node = Node("repository", path.name + "/", "repository", depth)
        elif path.is_dir():
            node = Node(f"dir:{rel}", path.name + "/", "directory", depth)
        else:
            node = Node(f"file:{rel}", path.name, "file", depth, path.suffix)
        nodes.append(node)
        if node.kind == "file" and functions and node.ext in PARSED_EXTS:
            for name, kind, line in parse_functions(path):
                fn = Node(f"fn:{rel}#{name}", name, kind, depth + 1, node.ext, line)
                nodes.append(fn)
                edges.append(Edge("contains", node.id, fn.id))
        if node.kind not in ("file", "function", "component"):
            entries = sorted(
                (p for p in path.iterdir() if p.name not in IGNORED),
                key=lambda p: (p.is_dir(), p.name.lower()),  # files first, then folders
            )
            for child in entries:
                child_id = visit(child, f"{rel}/{child.name}" if rel else child.name, depth + 1)
                edges.append(Edge("contains", node.id, child_id))
        return node.id

    # A single file is graphed on its own, so give it a non-empty path for its node ID.
    visit(root, "" if root.is_dir() else root.name, 0)
    return nodes, edges


def quote(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def node_line(node: Node, indent: str = "  ") -> str:
    if node.kind in SYMBOL_STYLES:
        fill, stroke = SYMBOL_STYLES[node.kind]
        attrs = f'shape=box, style="filled", fillcolor="{fill}", color="{stroke}", fontcolor="{stroke}", fontsize=10'
        tooltip = f"{node.id}:{node.line}"
        return f"{indent}{quote(node.id)} [label={quote(node.label + '()')}, tooltip={quote(tooltip)}, {attrs}];"
    if node.kind == "file":
        attrs = f'fillcolor="{FILE_FILLS.get(node.ext, DEFAULT_FILE_FILL)}", color="#9ca3af", fontcolor="#111827"'
    else:
        stroke = FOLDER_STROKES[node.depth % len(FOLDER_STROKES)]
        fill = FOLDER_FILLS[node.depth % len(FOLDER_FILLS)]
        attrs = f'fillcolor="{fill}", color="{stroke}", fontcolor="{stroke}", penwidth=1.5, fontname="Menlo Bold"'
    return f"{indent}{quote(node.id)} [label={quote(node.label)}, tooltip={quote(node.id)}, {attrs}];"


def to_dot(nodes: list[Node], edges: list[Edge], bucket_ts: bool) -> str:
    by_id = {n.id: n for n in nodes}

    def in_bucket(node_id: str) -> bool:
        node = by_id[node_id]
        return bucket_ts and node.kind == "file" and node.ext in BUCKETED_EXTS

    # Folder ID -> the bucketed files directly inside it, in folder order.
    buckets: dict[str, list[str]] = {}
    for e in edges:
        if in_bucket(e.target):
            buckets.setdefault(e.source, []).append(e.target)
    cluster_of = {folder: f"cluster_ts_{i}" for i, folder in enumerate(buckets)}

    lines = [
        "digraph structure {",
        "  rankdir=LR;",
        "  compound=true;",
        "  ranksep=0.6; nodesep=0.12;",
        '  bgcolor="white";',
        '  node [shape=box, style="rounded,filled", fontname="Menlo", fontsize=11, height=0.3, margin="0.12,0.04"];',
        '  edge [color="#9ca3af", arrowsize=0.6];',
    ]
    lines += [node_line(n) for n in nodes if not in_bucket(n.id)]
    for folder, files in buckets.items():
        lines.append(f"  subgraph {cluster_of[folder]} {{")
        lines.append(
            f'    label={quote(f".ts / .tsx ({len(files)})")}; labeljust=l; fontname="Menlo"; '
            'fontsize=10; fontcolor="#3b82f6";'
        )
        lines.append('    style="rounded,dashed"; color="#60a5fa"; bgcolor="#f8fbff";')
        lines += [node_line(by_id[f], "    ") for f in files]
        lines.append("  }")

    for e in edges:
        if not in_bucket(e.target):
            lines.append(f"  {quote(e.source)} -> {quote(e.target)} [tooltip={quote(e.id)}];")
            continue
        # Every bucketed file keeps an invisible edge so it stays one rank right of its folder.
        # The middle one also carries the visible edge, clipped at the bucket's border.
        files = buckets[e.source]
        if e.target == files[(len(files) - 1) // 2]:
            cluster = cluster_of[e.source]
            lines.append(
                f"  {quote(e.source)} -> {quote(e.target)} "
                f"[lhead={cluster}, tooltip={quote(f'contains:{e.source}->{cluster}')}];"
            )
        else:
            lines.append(f"  {quote(e.source)} -> {quote(e.target)} [style=invis];")
    lines.append("}")
    return "\n".join(lines) + "\n"


def main() -> None:
    here = Path(__file__).resolve().parent
    default_root = here.parent / "examples" / "todo-app"
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", nargs="?", type=Path, help="folder or .ts/.tsx file to graph (prompted for if omitted)")
    parser.add_argument("-o", "--out", type=Path, help="output SVG (default: code-to-graph/<name>-structure.svg)")
    parser.add_argument("--bucket-ts", action="store_true", help="group each folder's .ts/.tsx files into one box")
    parser.add_argument("--no-functions", action="store_true", help="leave out the functions in .ts/.tsx files")
    args = parser.parse_args()

    if args.root is None:
        typed = input("folder or file to graph (blank for examples/todo-app): ").strip()
        root = Path(typed).expanduser().resolve() if typed else default_root
    else:
        root = args.root.expanduser().resolve()
    if not root.exists():
        parser.error(f"{root} does not exist")
    if root.is_file() and root.suffix not in PARSED_EXTS:
        parser.error(f"{root} is not a folder or a {'/'.join(sorted(PARSED_EXTS))} file")
    svg_path = args.out or here / f"{root.stem}-structure.svg"
    dot_path = svg_path.with_suffix(".dot")

    nodes, edges = build(root, functions=not args.no_functions)
    dot_path.write_text(to_dot(nodes, edges, args.bucket_ts))
    counts = {k: sum(1 for n in nodes if n.kind in kinds) for k, kinds in {
        "folders": ("repository", "directory"), "files": ("file",), "functions": ("function", "component"),
    }.items()}
    print(f"wrote {dot_path} ({counts['folders']} folders, {counts['files']} files, "
          f"{counts['functions']} functions, {len(edges)} contains edges)")

    dot_bin = shutil.which("dot")
    if not dot_bin:
        print("warning: Graphviz `dot` not found, so only the DOT file was written", file=sys.stderr)
        return
    result = subprocess.run([dot_bin, "-Tsvg", str(dot_path), "-o", str(svg_path)], capture_output=True, text=True)
    if result.returncode != 0:
        print(f"warning: dot failed:\n{result.stderr}", file=sys.stderr)
        return
    print(f"wrote {svg_path}")


if __name__ == "__main__":
    main()
