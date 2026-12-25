"""Montagem em memória para ensaio integrado. Nenhuma saída de produção."""
import json
import re
import subprocess
from . import gerar as g


def replace(text, before, after):
    g.require(text.count(before) == 1, 'Contrato alterado. Rever montagem.')
    return text.replace(before, after)


def assemble(project, owner, email, bundle):
    g.require(project == 'demo-sgpa-oficial', 'Somente emulação')
    base = g.sources(g.ROOT, (g.HERE/'permitidos.sha256').read_text().splitlines())
    files = g.prepare(base)
    extras = {}
    for line in (g.HERE/'integracao.sha256').read_text().splitlines():
        sha, name = line.split('  ')
        path = g.ROOT/name
        g.require(re.fullmatch(r'(?:oficial/(?:conta|firebase|sdk)\.mjs|oficial/package(?:-lock)?\.json|'
                               r'experimental/conexao\.mjs|sgpa/(?:firestore|replicacao)\.mjs)', name)
                  and path.resolve() == path
                  and name not in extras, 'Origem inválida')
        data = path.read_bytes()
        g.require(g.digest(data) == sha, 'Revisar '+name)
        extras[name] = data.decode()
    for path in ['experimental/conexao.mjs','sgpa/firestore.mjs','sgpa/replicacao.mjs']:
        files[path] = extras[path]
    files['experimental/conta.mjs'] = extras['oficial/conta.mjs']
    files['sgpa/firebase.mjs'] = replace(extras['oficial/firebase.mjs'],
        'https://firestore.googleapis.com','http://127.0.0.1:18080')
    files['sgpa/sdk.mjs'] = bundle(extras)
    config = dict(projectId=project,authDomain=project+'.firebaseapp.com',apiKey='demo')
    files['sgpa/config.mjs'] = ('export const config='+json.dumps(config)+
                                ',owner='+json.dumps(owner)+',authorizedEmail='+json.dumps(email)+';')
    del files['sgpa/bloqueado.mjs']
    path = 'sgpa/persistencia.mjs'
    code = replace(base[path], g.IMPORT,
                   "import {remote as emulator, resume} from './firebase.mjs';")
    namespace = 'sgpa-ensaio-integrado-'+project
    files[path] = replace(code, 'demo-sgpa-integrado-', namespace+'-')
    files['sgpa/backup.mjs'] = replace(base['sgpa/backup.mjs'],
                                       'sgpa-laboratorio-ficticio', namespace)
    entries = {}
    for path in files:
        if path.endswith('.html'):
            files[path] = files[path].replace(g.NOTICE, 'ENSAIO — dados fictícios · sincronização emulada')
            if path != 'index.html':
                entries[path] = re.search(r'<script type="module" src="([^"]+)"', files[path])[1]
    subprocess.run(['node','--experimental-vm-modules',str(g.HERE/'validar.mjs')],
                   input=json.dumps(dict(files=files, entries=entries)),text=True,check=True)
    return files
