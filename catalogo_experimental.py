"""Gerar com python3 catalogo_experimental.py após adicionar ou remover HTMLs."""
from html.parser import HTMLParser
from pathlib import Path
import argparse
import json
import time

ROOT = Path(__file__).resolve().parent / "experimental"


class Metadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks = []
        self.reading = False

    def handle_starttag(self, tag, attrs):
        if tag == 'script' and dict(attrs).get('id') == 'learning-meta':
            self.reading = True
            self.blocks.append('' if dict(attrs).get('type') == 'application/json' else None)

    def handle_data(self, data):
        if self.reading and self.blocks[-1] is not None:
            self.blocks[-1] += data

    def handle_endtag(self, tag):
        if tag == 'script':
            self.reading = False


def discover(root):
    rows = []
    for path in sorted(root.rglob('*.html')):
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
            continue
        file = path.relative_to(root).as_posix()
        parser = Metadata()
        try:
            parser.feed(path.read_text(encoding='utf-8'))
            parser.close()
            if not parser.blocks:
                continue
            if len(parser.blocks) != 1 or parser.reading or not parser.blocks[0]:
                raise ValueError()
            raw = json.loads(parser.blocks[0])
            json.dumps(raw, allow_nan=False)
            rows.append(dict(file=file, manifest=raw))
        except (ValueError, RecursionError):
            rows.append(dict(file=file, error='Bloco learning-meta inválido'))
    return dict(version=1, games=rows)


def generate(root):
    output = root / 'catalogo.json'
    data = json.dumps(discover(root), ensure_ascii=False, indent=2)+'\n'
    if output.exists() and output.read_text(encoding='utf-8') == data:
        return False
    temporary = output.with_suffix('.json.tmp')
    temporary.write_text(data, encoding='utf-8')
    temporary.replace(output)
    return True


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Indexa os manifestos do laboratório SGPA/1.')
    parser.add_argument('--watch', action='store_true', help='Reexaminar os HTMLs a cada dois segundos')
    options = parser.parse_args()
    try:
        while True:
            if generate(ROOT):
                print('Índice atualizado. Recarregue a biblioteca.', flush=True)
            if not options.watch:
                break
            time.sleep(2)
    except KeyboardInterrupt:
        pass
