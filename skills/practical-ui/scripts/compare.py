#!/usr/bin/env python3
"""Compare local screen captures offline, without resampling or rewriting the originals."""
import argparse
from base64 import b64encode
from html import escape
from pathlib import Path


def figure(path: Path) -> str:
    raw = path.read_bytes()
    if raw.startswith(b'\x89PNG\r\n\x1a\n'):
        mime = 'png'
    elif raw.startswith(b'\xff\xd8\xff'):
        mime = 'jpeg'
    elif raw.startswith(b'RIFF') and raw[8:12] == b'WEBP':
        mime = 'webp'
    else:
        raise ValueError(f'Expected a PNG, JPEG or WebP capture in {path.name}')
    data = b64encode(raw).decode('ascii')
    name = escape(path.name, quote=True)
    return (f'<figure><figcaption>{name}</figcaption>'
            f'<img alt="{name}" src="data:image/{mime};base64,{data}"></figure>')


HEADER = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>Screen comparison</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f0f1f4;color:#1b2030;font:15px/1.5 system-ui,sans-serif}
header{position:sticky;top:0;left:0;z-index:1;background:white;display:flex;gap:22px;
align-items:center;padding:18px 26px;border-bottom:1px solid #d1d6e2}
label{cursor:pointer;padding:6px 4px}
input{accent-color:#503bc2}
main{display:flex;align-items:flex-start;gap:22px;padding:28px}
figure{margin:0}
figcaption{margin-bottom:10px;font:13px ui-monospace,monospace;overflow-wrap:anywhere;max-width:26em}
img{display:block;width:auto;max-width:none;box-shadow:0 3px 20px #15203814;filter:grayscale(var(--g,0)) blur(var(--b,0))}
body:has(#small:checked) img{width:220px}
body:has(#gray:checked){--g:1}
body:has(#soft:checked){--b:5px}
</style>
<header><strong>Screen comparison</strong>
<label><input type="checkbox" id="small" checked> Thumbnail</label>
<label><input type="checkbox" id="gray"> Grayscale</label>
<label><input type="checkbox" id="soft"> Blur</label>
<span>Uncheck all to view source pixels.</span></header><main>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True, help='New local .html path')
    parser.add_argument('screens', type=Path, nargs='+')
    args = parser.parse_args()
    if args.out.suffix.lower() != '.html':
        parser.error('Choose an .html output file')
    try:
        figures = ''.join(figure(path) for path in args.screens)
        with args.out.open('x', encoding='utf-8') as stream:
            stream.write(HEADER + figures + '</main></html>')
    except (ValueError, OSError) as err:
        parser.error(str(err))


if __name__ == '__main__':
    main()
