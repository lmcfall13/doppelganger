#!/usr/bin/env python3
"""layer 1 of the graph, one node per folder or file, and a
`contains` edge from each folder to every folder and file directly inside it.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

IGNORED = {"node_modules", ".git", ".expo", "dist", "web-build", "__pycache__", ".DS_Store"}
BUCKETED_EXTS = {".ts", ".tsx"}

# Folders are coloured by depth and files by extension, as in the tree diagram.
FOLDER_FILLS = ["#eef2ff", "#ecfdf5", "#fff7ed", "#fdf2f8", "#f0f9ff"]
FOLDER_STROKES = ["#6366f1", "#10b981", "#f97316", "#ec4899", "#0ea5e9"]
FILE_FILLS = {
    ".ts": "#dbeafe", ".tsx": "#bacbe3", ".json": "#fef9c3",
    ".md": "#e5e7eb", ".png": "#fce7f3", ".py": "#dcfce7",
}
DEFAULT_FILE_FILL = "#f3f4f6"


@dataclass
class Node:
    id: str
    label: str
    kind: str  # "repository", "directory" or "file"
    depth: int
    ext: str = ""


@dataclass
class Edge:
    kind: str
    source: str
    target: str

    @property
    def id(self) -> str:
        return f"{self.kind}:{self.source}->{self.target}"


def build(root: Path) -> tuple[list[Node], list[Edge]]:
    """Walk `root` and return its folders and files as nodes"""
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
        if node.kind != "file":
            entries = sorted(
                (p for p in path.iterdir() if p.name not in IGNORED),
                key=lambda p: (p.is_dir(), p.name.lower()),  # files first, then folders
            )
            for child in entries:
                child_id = visit(child, f"{rel}/{child.name}" if rel else child.name, depth + 1)
                edges.append(Edge("contains", node.id, child_id))
        return node.id

    visit(root, "", 0)
    return nodes, edges


def quote(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def node_line(node: Node, indent: str = "  ") -> str:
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
    parser.add_argument("root", nargs="?", type=Path, help="folder to graph (prompted for if omitted)")
    parser.add_argument("-o", "--out", type=Path, help="output SVG (default: code-to-graph/<folder>-structure.svg)")
    parser.add_argument("--bucket-ts", action="store_true", help="group each folder's .ts/.tsx files into one box")
    args = parser.parse_args()

    if args.root is None:
        typed = input("folder to graph (blank for examples/todo-app): ").strip()
        root = Path(typed).resolve() if typed else default_root
    else:
        root = args.root.resolve()
    if not root.is_dir():
        parser.error(f"{root} is not a folder")
    svg_path = args.out or here / f"{root.name}-structure.svg"
    dot_path = svg_path.with_suffix(".dot")

    nodes, edges = build(root)
    dot_path.write_text(to_dot(nodes, edges, args.bucket_ts))
    folders = sum(1 for n in nodes if n.kind != "file")
    print(f"wrote {dot_path} ({folders} folders, {len(nodes) - folders} files, {len(edges)} contains edges)")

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
