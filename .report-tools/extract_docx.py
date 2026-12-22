# -*- coding: utf-8 -*-
"""Dump the text structure of a .docx (paragraph styles + tables) to a UTF-8 text file."""
import sys, zipfile, re
import xml.etree.ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'


def para_text(p):
    parts = []
    for node in p.iter():
        if node.tag == W + 't':
            parts.append(node.text or '')
        elif node.tag == W + 'tab':
            parts.append('\t')
        elif node.tag == W + 'br':
            parts.append('\n')
    return ''.join(parts)


def para_style(p):
    ppr = p.find(W + 'pPr')
    if ppr is None:
        return ''
    st = ppr.find(W + 'pStyle')
    if st is None:
        return ''
    return st.get(W + 'val') or ''


def main(path, out):
    z = zipfile.ZipFile(path)
    xml = z.read('word/document.xml')
    root = ET.fromstring(xml)
    body = root.find(W + 'body')
    lines = []
    img_count = 0
    for child in body:
        if child.tag == W + 'p':
            txt = para_text(child)
            style = para_style(child)
            # detect images
            drawings = list(child.iter(W + 'drawing')) + list(child.iter(W + 'pict'))
            img_count += len(drawings)
            if drawings:
                lines.append('[HINH ANH] <style=%s>' % style)
            if txt.strip():
                prefix = '[%s] ' % style if style else ''
                lines.append(prefix + txt)
        elif child.tag == W + 'tbl':
            rows = child.findall(W + 'tr')
            lines.append('[BANG] %d dong' % len(rows))
            for tr in rows[:6]:
                cells = []
                for tc in tr.findall(W + 'tc'):
                    ct = ' '.join(para_text(p) for p in tc.findall(W + 'p'))
                    cells.append(ct.strip())
                lines.append('  | ' + ' | '.join(cells))
            if len(rows) > 6:
                lines.append('  | ...')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print('paragraphs=%d images=%d' % (len(lines), img_count))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
