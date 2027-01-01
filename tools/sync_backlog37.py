"""Synchronize the V37 CSV and existing workbook from its canonical JSON.

Keep the 17 sheets, tables, styles, formulas and historical sheets. Only current
backlog cells and summary values change. No spreadsheet dependency is required.
"""
from collections import Counter
import csv
import json
from pathlib import Path
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
ET.register_namespace('x', NS)
ET.register_namespace('r', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
tag = lambda name: '{'+NS+'}'+name


def sync(root=ROOT):
    folder = root/'planning'
    path = folder/'BACKLOG_V37.json'
    data = json.loads(path.read_text())
    rows = data['rows']
    if len(rows) != 136 or len({r[0] for r in rows}) != 136 or any(len(r) != 11 for r in rows):
        raise ValueError('Les 136 identifiants et onze colonnes doivent être conservés.')
    counts = dict(Counter(r[3] for r in rows))
    if set(counts)-{'Fait', 'Partiel', 'À faire', 'À valider'}:
        raise ValueError('Statut V37 inconnu.')
    book = folder/'DIVA_PULSE_MANQUANTS_V37.xlsx'
    with zipfile.ZipFile(book) as archive:
        members = [(info, archive.read(info.filename)) for info in archive.infolist()]
    content = {info.filename:raw for info, raw in members}
    strings = [''.join(n.itertext()) for n in ET.fromstring(content['xl/sharedStrings.xml'])] if 'xl/sharedStrings.xml' in content else []

    def cells(tree):
        return {c.attrib['r']:c for c in tree.iter(tag('c'))}

    def value(cell):
        if cell.attrib.get('t') == 'inlineStr':
            return ''.join(cell.find(tag('is')).itertext())
        v = cell.find(tag('v'))
        raw = v.text if v is not None else ''
        return strings[int(raw)] if cell.attrib.get('t') == 's' else raw

    def write(cell, text, *, numeric=False):
        if not numeric and value(cell) == str(text):
            return
        for child in list(cell):
            if child.tag != tag('f'):
                cell.remove(child)
        cell.set('t', 'n' if numeric else 'inlineStr')
        if numeric:
            ET.SubElement(cell, tag('v')).text = str(text)
        else:
            span = ET.SubElement(cell, tag('is'))
            ET.SubElement(span, tag('t'), {'{http://www.w3.org/XML/1998/namespace}space':'preserve'}).text = str(text)

    main = ET.fromstring(content['xl/worksheets/sheet2.xml'])
    current = cells(main)
    for n, row in enumerate(rows, 6):
        if value(current[f'A{n}']) != row[0]:
            raise ValueError('Ordre des identifiants modifié : '+row[0])
        for column, text in zip('ABCDEFGHIJK', row):
            write(current[f'{column}{n}'], text)
    summary = ET.fromstring(content['xl/worksheets/sheet1.xml'])
    current = cells(summary)
    total, done = len(rows), counts.get('Fait', 0)
    for cell, number in {'A10':total, 'D10':done, 'G10':total-done,
                         **{f'C{n}':counts.get(status,0) for n,status in enumerate(['Fait','Partiel','À faire','À valider','Bloqué'],19)},
                         **{f'G{n}':sum(r[2]==priority and r[3]!='Fait' for r in rows) for n,priority in enumerate(['P0','P1','P2'],19)}}.items():
        write(current[cell], number, numeric=True)
    write(current['A3'], 'Révision parallèle V37 : critères reliés aux fonctionnalités et aux preuves actuelles. Les onglets de livraison antérieurs restent historiques.')
    write(current['A25'], 'Preuves et limites : docs/validation/bible_parallel.json et execution20.json ; les tests logiciels ne certifient ni appareils physiques ni fidélité artistique officielle.')
    write(current['A32'], 'PR : https://github.com/darknigthmare/Diva-Pulse/pull/20\nContrôle : tools/verify_pr37.py ; mêmes lignes dans Excel, JSON et CSV.')
    content['xl/worksheets/sheet1.xml'] = ET.tostring(summary, encoding='utf-8', xml_declaration=True)
    content['xl/worksheets/sheet2.xml'] = ET.tostring(main, encoding='utf-8', xml_declaration=True)
    temporary = book.with_suffix('.xlsx.tmp')
    try:
        with zipfile.ZipFile(temporary, 'w') as archive:
            for info, _ in members:
                archive.writestr(info, content[info.filename])
        with zipfile.ZipFile(temporary) as archive:
            if archive.testzip() is not None:
                raise ValueError('Classeur corrompu.')
        temporary.replace(book)
    finally:
        temporary.unlink(missing_ok=True)
    data['statusCounts'] = counts
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')
    with (folder/'MANQUANTS_V37.csv').open('w', encoding='utf-8-sig', newline='') as stream:
        csv.writer(stream, lineterminator='\n').writerows([data['columns'], *rows])
    return counts


if __name__ == '__main__':
    print(sync())
