"""python3 -B tests/pacote.py — perfis e arquivos descartáveis."""
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from distribuicao import gerar as g


class Pacote(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lines = (g.HERE/'permitidos.sha256').read_text().splitlines()
        cls.inputs = g.sources(g.ROOT, cls.lines)
        cls.data = g.archive(g.prepare(cls.inputs))

    def test_repetir(self):
        self.assertEqual(self.data, g.archive(g.prepare(dict(reversed(self.inputs.items())))))

    def test_negativos(self):
        for bad in ['../arquivo','sgpa/emulador.mjs','experimental/soma.html','backup.json',
                    'tests/test.mjs','docs/manual.md','.env','experimental/historico.json']:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                g.sources(g.ROOT, ['0'*64+'  '+bad])
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'sgpa').mkdir()
            f = root/'sgpa/nucleo.mjs'
            f.write_text('conteúdo não aprovado')
            row = next(x for x in self.lines if x.endswith('sgpa/nucleo.mjs'))
            with self.assertRaises(ValueError):
                g.sources(root, [row])
            f.unlink()
            f.symlink_to(g.ROOT/'sgpa/nucleo.mjs')
            with self.assertRaises(ValueError):
                g.sources(root, [row])

    def test_dependencias(self):
        bad = self.inputs.copy()
        del bad['experimental/mapas.mjs']
        with self.assertRaises(subprocess.CalledProcessError):
            g.prepare(bad)
        for suffix in ['fetch("arquivo")', 'import("./extra.mjs")', 'BEGIN RSA PRIVATE KEY']:
            with self.assertRaises(ValueError):
                g.prepare({**self.inputs, g.BIB:self.inputs[g.BIB]+suffix})

    def test_matematica_vazia_com_hash_atualizado(self):
        path = 'sgpa/matematica.mjs'
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name, text in self.inputs.items():
                (root/name).parent.mkdir(exist_ok=True)
                (root/name).write_bytes(text.encode())
            (root/path).write_bytes(b'')
            lines = [g.digest(b'')+'  '+path if line.endswith(path) else line for line in self.lines]
            inputs = g.sources(root, lines)
            self.assertEqual(inputs[path], '')
            with self.assertRaises(subprocess.CalledProcessError):
                g.prepare(inputs)

    def test_avaliador(self):
        path = 'experimental/treino-silabas.html'
        wrong = self.inputs[path].replace('port.segmentacao.v1', 'port.incompativel.v1')
        self.assertNotEqual(wrong, self.inputs[path])
        with self.assertRaises(subprocess.CalledProcessError):
            g.prepare({**self.inputs, path:wrong})

    def test_versao(self):
        def run(mode, path, *args):
            return subprocess.run([sys.executable,'-B',g.HERE/'gerar.py',mode,path,*args],
                                  capture_output=True).returncode
        with tempfile.TemporaryDirectory() as tmp:
            blocked = subprocess.run([sys.executable,'-B',g.HERE/'gerar.py','producao',tmp],
                                     capture_output=True, text=True)
            self.assertNotEqual(blocked.returncode, 0)
            for gate in ['E70.30-01','E70.30-02','lista permitida','pacote final']:
                self.assertIn(gate, blocked.stderr)
            self.assertFalse(list(Path(tmp).iterdir()))
            self.assertEqual(run('experimental', tmp), 0)
            package, = Path(tmp).iterdir()
            self.assertEqual(run('verificar', package), 0)
            self.assertEqual(run('verificar', package, '--anterior',g.digest(self.data)), 0)
            self.assertNotEqual(run('verificar', package, '--anterior','0'*64), 0)
            package.write_bytes(b'alterado')
            self.assertNotEqual(run('verificar', package, '--anterior',g.digest(self.data)), 0)
            self.assertNotEqual(run('verificar', package), 0)
            self.assertNotEqual(run('experimental', tmp), 0)
            self.assertEqual(package.read_bytes(), b'alterado')
            package.write_bytes(self.data)
            self.assertEqual(run('verificar', package), 0)

    def test_navegacao(self):
        with ZipFile(io.BytesIO(self.data)) as z:
            files = {name:z.read(name) for name in z.namelist()}
        games = json.loads(files['experimental/catalogo.json'])['games']
        self.assertEqual(len(games),6)
        self.assertFalse(any('soma' in name or 'emulador' in name for name in files))
        errors = []
        def serve(route):
            url = urlsplit(route.request.url)
            name = url.path[1:] or 'index.html'
            if url.hostname != 'ensaio.invalid' or name not in files:
                errors.append(name)
                return route.abort()
            mime = {'.mjs':'text/javascript','.html':'text/html','.json':'application/json'}
            route.fulfill(body=files[name], content_type=mime[Path(name).suffix]+'; charset=utf-8')
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
            for mobile in (False, True):
                page = browser.new_page(is_mobile=mobile, has_touch=mobile,
                                        viewport=dict(width=360 if mobile else 1200,height=800))
                page.context.route('**/*', serve)
                page.on('pageerror', lambda exc: errors.append(str(exc)))
                page.goto('https://ensaio.invalid/')
                expect(page.locator('#count')).to_have_text('Jogos encontrados · 6')
                for row in games:
                    page.goto('https://ensaio.invalid/experimental/'+row['file'])
                    button = page.locator('#activate')
                    button.tap(timeout=4000) if mobile else button.click(timeout=4000)
                    expect(page.locator('#free')).to_be_visible()
                    page.click('#free',timeout=4000)
                    expect(page.locator('#exercise')).to_be_visible()
                page.context.close()
            browser.close()
        self.assertEqual(errors, [])


if __name__ == '__main__':
    unittest.main()
