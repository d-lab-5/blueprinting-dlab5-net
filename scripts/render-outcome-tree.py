#!/usr/bin/env python3
"""Draws the outcome tree of an operating-model graph as SVG.

    render-outcome-tree.py <graph.ttl> <out.svg>

A view: it holds no facts of its own and names the graph version it shows,
the SHA-256 of the file.
"""
import hashlib
import sys
import textwrap
from html import escape
from pathlib import Path

from rdflib import RDF, RDFS, Graph, Namespace

ROOT = Path(__file__).resolve().parent.parent
OM = Namespace("https://blueprinting.dlab5.net/ns/om#")
ORG = Namespace("http://www.w3.org/ns/org#")
PROV = Namespace("http://www.w3.org/ns/prov#")
W, GAP, PAD, LINE = 300, 30, 14, 19
COLOURS = {"Core": "#2f5d8a", "Platform": "#5b4b8a", "Incubation": "#9a5b13", "Transformation": "#2c6e49"}


def render(path):
    data = Path(path).read_bytes()
    g = Graph().parse(data=data, format="turtle")
    name = lambda x: str(g.value(x, RDFS.label))  # noqa: E731
    term = lambda x: str(x).rsplit("#", 1)[-1]  # noqa: E731

    def number(x):
        return "?" if x is None else f"{float(x):g}"

    def lines(stream):
        """(css class, text) for every line in a value stream's card."""
        person = g.value(stream, OM.accountable)
        out = [("small", f"{term(g.value(stream, OM.focus))} · {term(g.value(stream, OM.status)).lower()}"),
               ("text" if person else "open", "Accountable: " + (name(person) if person else "Open"))]
        for o in sorted(g.subjects(OM.objectiveOf, stream), key=name):
            out += [("gap", ""), *(("strong", t) for t in textwrap.wrap(name(o), 36))]
            for k in sorted(g.subjects(OM.keyResultOf, o), key=name):
                latest = sorted(g.subjects(OM.measures, k), key=lambda m: g.value(m, PROV.generatedAtTime))
                now = number(g.value(latest[-1], OM.value)) if latest else "not measured"
                base, target = g.value(k, OM.baseline), g.value(k, OM.target)
                out.append(("text", "• " + name(k)))
                out.append(("open", "   baseline and target: Open") if base is None or target is None else
                           ("small", f"   {number(base)} → {number(target)}, last measured {now}"))
        for t in sorted(g.subjects(OM.worksOn, stream), key=name):
            members = [g.value(m, ORG.member) for m in g.subjects(ORG.organization, t)]
            people = [m for m in members if (m, RDF.type, PROV.Person) in g]
            kind = "no members yet" if not members else "agents only" if not people else \
                "people and agents" if len(people) < len(members) else "people"
            out += [("gap", ""), ("strong", name(t)),
                    ("small" if members else "open", f"{kind} · {term(g.value(t, OM.status)).lower()}")]
        for d in sorted(g.subjects(OM.contributesTo, stream), key=name):
            out += [("gap", ""), ("strong", name(d)), ("small", "independent domain")]
        return out

    children = lambda s: sorted(g.subjects(OM.parent, s), key=name)  # noqa: E731
    root = next(s for s in g.subjects(RDF.type, OM.ValueStream) if g.value(s, OM.parent) is None)
    place, rows = {}, {}

    def layout(stream, depth, left):
        """Leaves side by side, a parent centred above its children."""
        rows.setdefault(depth, []).append(stream)
        right = left
        for c in children(stream):
            right = layout(c, depth + 1, right)
        if right == left:
            right = left + W + GAP
        place[stream] = (left + right - GAP - W) / 2
        return right

    width = layout(root, 0, GAP)
    height_of = lambda s: 34 + PAD + sum(9 if c == "gap" else LINE for c, _ in lines(s)) + 4  # noqa: E731
    top, y = {}, 78
    for depth in sorted(rows):
        for s in rows[depth]:
            top[s] = y
        y += max(height_of(s) for s in rows[depth]) + 46
    height = y - 46 + GAP

    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" '
           f'role="img" aria-label="Outcome tree of {escape(name(root))}">',
           "<style>text{font:14px system-ui,sans-serif;fill:#1c2530}.small{fill:#4d5a68;font-size:13px}"
           ".strong{font-weight:600}.open{fill:#a8321f;font-weight:600}.head{fill:#fff;font-size:15px;font-weight:600}"
           ".title{font-size:20px;font-weight:600}</style>",
           f'<rect width="{width}" height="{height}" fill="#f6f7f9"/>',
           f'<text class="title" x="{GAP}" y="34">Outcome tree: {escape(name(root))}</text>',
           f'<text class="small" x="{GAP}" y="56">Graph version {hashlib.sha256(data).hexdigest()[:12]} · '
           f'{g.value(next(g.subjects(RDF.type, OM.OperatingModel)), OM.languageVersion)}</text>']
    for s in place:
        for c in children(s):
            x1, y1, x2, y2 = place[s] + W / 2, top[s] + height_of(s), place[c] + W / 2, top[c]
            svg.append(f'<path d="M{x1} {y1}V{y2 - 22}H{x2}V{y2}" fill="none" stroke="#8a96a3" stroke-width="1.5"/>')
    for s, x in sorted(place.items()):
        colour, y = COLOURS[term(g.value(s, OM.focus))], top[s]
        dash = ' stroke-dasharray="6 4"' if g.value(s, OM.status) == OM.Draft else ""
        svg.append(f'<rect x="{x}" y="{y}" width="{W}" height="{height_of(s)}" rx="8" fill="#fff" stroke="{colour}" stroke-width="1.5"{dash}/>')
        svg.append(f'<path d="M{x} {y + 34}v-26a8 8 0 0 1 8-8h{W - 16}a8 8 0 0 1 8 8v26z" fill="{colour}"/>')
        svg.append(f'<text class="head" x="{x + PAD}" y="{y + 22}">{escape(name(s))}</text>')
        y += 34 + PAD + 6
        for css, text in lines(s):
            if css == "gap":
                y += 9
                continue
            indent = 14 if text.startswith("   ") else 0
            svg.append(f'<text class="{css}" x="{x + PAD + indent}" y="{y}">{escape(text.strip())}</text>')
            y += LINE
    return "\n".join([*svg, "</svg>", ""])


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(render(sys.argv[1]))
