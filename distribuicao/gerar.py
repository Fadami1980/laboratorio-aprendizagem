"""Python 3.10+ e Node 24. Somente ensaio local com dados fictícios."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
from catalogo_experimental import Metadata

BIB = 'experimental/biblioteca.html'
NOTICE = 'EXPERIMENTAL — apenas dados fictícios · sem sincronização'
LOCAL = """import {openExperimentalCore} from '../sgpa/persistencia.mjs';
export function workspace(redraw,gameScope=null) {
  return openExperimentalCore({gameScope,onChange:redraw,localProfile:'ensaio7029'});
}
"""
BLOCK = """export function resume(){throw Error('Autenticação indisponível')}
export const emulator = resume;
"""
IMPORT = "import { emulator, resume } from './emulador.mjs';"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sources(root, lines):
    files = {}
    for line in lines:
        sha, path = line.split('  ')
        require(re.fullmatch(r'(?:experimental/(?:biblioteca\.html|treino-[a-z0-9-]+\.html|curriculo\.json|[a-z0-9_-]+\.mjs)|sgpa/[a-z0-9_-]+\.mjs)', path)
                and Path(path).stem not in {'soma','emulador','sincronizacao','testes','conta'}
                and path not in files, 'Caminho não permitido ou duplicado')
        src = root / path
        require(src.resolve() == src and src.is_file(), 'Ausente ou link: '+path)
        data = src.read_bytes()
        require(digest(data) == sha, 'Revisão necessária: '+path)
        files[path] = data.decode('utf8')
    return files


def prepare(files):
    files = files.copy()
    path = 'sgpa/persistencia.mjs'
    require(files[path].count(IMPORT) == 1, 'Reavaliar dependência experimental')
    files[path] = files[path].replace(IMPORT, IMPORT.replace('emulador','bloqueado'))
    files['sgpa/bloqueado.mjs'] = BLOCK
    files['experimental/conta.mjs'] = LOCAL
    games, entries = [], {}
    for path, text in sorted(files.items()):
        scan = text
        if path == 'sgpa/catalogo.mjs':
            scan = scan.replace("fetch(new URL('../experimental/'+name+'.json',import.meta.url)", '')
        forbidden = (r'127\.0\.0\.1|localhost|emulador\.mjs|\b(?:fetch|import|url|Worker)\s*\('
                     r'|@import|BEGIN .*PRIVATE KEY|AIza[\w-]{35}|github_pat_|ghp_\w{30}')
        require(not re.search(forbidden, scan, re.I), 'Referência não autorizada: '+path)
        if not path.endswith('.html'):
            continue
        scripts = re.findall(r'<script type="module" src="([^"]+)"></script>', text)
        require(len(scripts) == 1 and len(re.findall(r'\bsrc\s*=', text, re.I)) == 1
                and not re.search(r'<(?:base|link|iframe|object)\b', text, re.I), 'Rever recursos: '+path)
        for link in re.findall(r'href="([^"]+)"', text):
            require(link.split('?')[0] == 'biblioteca.html' or
                    link.startswith('https://www.planalto.gov.br/'), 'Link inesperado')
        entries[path] = scripts[0]
        files[path], count = re.subn(r'(</style>)', r'\1<aside>'+NOTICE+'</aside>', text, count=1)
        require(count, 'Sem marcador de estilo')
        if path != BIB:
            parser = Metadata()
            parser.feed(text)
            parser.close()
            require(len(parser.blocks) == 1 and not parser.reading, 'Manifesto inválido')
            games.append(dict(file=Path(path).name, manifest=json.loads(parser.blocks[0])))
    require(BIB in entries, 'Biblioteca ausente')
    files['experimental/catalogo.json'] = json.dumps(dict(version=1, games=games), allow_nan=False)
    subprocess.run(['node','--experimental-vm-modules',str(HERE/'validar.mjs')],
                   input=json.dumps(dict(files=files, entries=entries)), text=True, check=True)
    files['index.html'] = ('<!doctype html><meta charset="utf-8"><title>'+NOTICE+
                           '</title><meta http-equiv="refresh" content="0;url='+BIB+'">'+
                           '<a href="'+BIB+'">Biblioteca experimental</a>')
    return files


def archive(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as out:
        for name, text in sorted(files.items()):
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, text.encode())
    return buf.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('modo', choices=['experimental','producao','verificar'])
    parser.add_argument('destino', type=Path, help='Diretório externo ou ZIP para verificar')
    parser.add_argument('--anterior', help='SHA-256 confiável de ensaio anterior para reversão')
    args = parser.parse_args()
    if args.anterior is not None:
        require(args.modo == 'verificar' and re.fullmatch('[0-9a-f]{64}', args.anterior),
                'Informe a referência externa somente em verificar')
        previous = args.destino
        require(previous.name == 'sgpa-experimental-'+args.anterior+'.zip'
                and not previous.is_symlink() and digest(previous.read_bytes()) == args.anterior,
                'Versão anterior divergente')
        print('Cópia idêntica à referência externa. Uso experimental apenas.')
        return
    # Não há opção de contorno. A futura autorização valerá para um único hash.
    require(args.modo != 'producao',
            'Produção bloqueada. Exigências para o mesmo SHA-256: '
            'E70.30-01 dependências funcionais, E70.30-02 avaliadores compatíveis, '
            'revisão da lista permitida, teste funcional do pacote final, '
            'validação de autenticação e regras oficiais e autorização do proprietário.')
    files = sources(ROOT, (HERE/'permitidos.sha256').read_text().splitlines())
    data = archive(prepare(files))
    name = 'sgpa-experimental-'+digest(data)+'.zip'
    dest = args.destino.resolve()
    if args.modo == 'verificar':
        require(dest.name == name and dest.read_bytes() == data, 'Versão ou integridade divergente')
        print('Íntegro para ensaio local', name)
        return
    require(dest.is_dir() and not dest.is_relative_to(ROOT), 'Use diretório externo existente')
    target = dest / name
    if not target.exists():
        with tempfile.NamedTemporaryFile(dir=dest) as tmp:
            tmp.write(data)
            tmp.flush()
            os.link(tmp.name, target)
    require(not target.is_symlink() and target.read_bytes() == data, 'Arquivo divergente, preservado')
    print(target)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
