"""C01–C06 no Chromium com diretório de jogos e perfil descartáveis."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from playwright.sync_api import sync_playwright, expect
from soma import assets, root, url, launch, answer

sys.path.insert(0, str(root))
from catalogo_experimental import discover, generate

base = url + 'experimental/'
index = base + 'catalogo.json'
curriculum = base + 'curriculo.json'


def run(p, mobile):
    with TemporaryDirectory() as profile:
        page = launch(p, profile, mobile)
        page.set_default_timeout(6000)
        find = page.locator
        expect(find('#activate')).to_be_visible()
        page.goto(base+'biblioteca.html')
        expect(find('#count')).to_have_text('Jogos encontrados · 3')
        expect(find('#tree')).to_contain_text('Sem jogo disponível')
        expect(find('#games [data-game="mat.lab.soma"] strong')).to_have_text('inativo')
        page.click('#games [data-game="mat.lab.soma"] button')
        expect(find('#suggestion')).to_contain_text('Matemática · Soma')
        page.click('#games [data-game="mat.lab.soma"] a')
        page.click('#free')
        expect(find('#eq')).to_be_visible()
        page.keyboard.type(answer(page))
        expect(find('#status')).to_contain_text('salva localmente')
        page.click('#end')
        page.click('a[href="biblioteca.html"]')
        page.click('#games [data-game="mat.lab.soma"] button')
        expect(find('#games [data-game="mat.lab.soma"] strong')).to_have_text('arquivado')
        original = assets[index]
        assets[index] = b'{"version":1,"games":[]}'
        page.reload()
        expect(find('#games [data-game="mat.lab.soma"] strong')).to_have_text('ausente')
        assets[index] = original
        page.reload()
        expect(find('#games [data-game="mat.lab.soma"] strong')).to_have_text('arquivado')
        page.click('#games [data-game="mat.lab.soma"] button')
        page.click('#games [data-game="mat.lab.soma"] a')
        expect(find('#history')).to_have_text('Respostas salvas · 1')
        page.context.close()


def scale(p):
    with TemporaryDirectory() as folder, TemporaryDirectory() as profile:
        directory = Path(folder)
        template = json.loads(assets[index])['games'][0]['manifest']
        for i in range(100):
            m = dict(template, gameId=f'cart.{i}', disciplineId='cartografia',
                     title=f'Mapa {i}', keywords=['bússola'], contentIds=['cart.escala'])
            (directory/f'jogo{i}.html').write_text(
                '<script type="application/json" id="learning-meta">'+json.dumps(m)+'</script>')
        (directory/'ignorar.html').write_text('<main>Diagnóstico</main>')
        (directory/'erro.html').write_text('<script id="learning-meta" type="application/json">{</script>')
        assert generate(directory)
        assert not generate(directory)
        data = json.loads((directory/'catalogo.json').read_text())
        assert len(data['games']) == 101
        assets[index] = json.dumps(data).encode()
        c = json.loads(assets[curriculum])
        c['contents'].append(dict(discipline='Cartografia', disciplineId='cartografia', theme='Mapas',
                                  subtheme='Leitura gráfica', content='Escala', contentId='cart.escala',
                                  skills=['Interpretar escalas']))
        assets[curriculum] = json.dumps(c).encode()
        page = launch(p, profile, True)
        page.goto(base+'biblioteca.html')
        expect(page.locator('#notice')).to_contain_text('erro.html')
        page.select_option('#discipline','Cartografia')
        page.select_option('#state','inativo')
        page.fill('#query','BUSSOLA GRAFICA escala')
        expect(page.locator('#games article')).to_have_count(100)
        page.fill('#query','MAPA 99')
        expect(page.locator('#games article')).to_have_count(1)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.fill('#query','inexistente')
        expect(page.locator('#count')).to_contain_text('Nenhum')
        page.context.close()


if __name__ == '__main__':
    assert discover(root/'experimental') == json.loads(assets[index])
    with sync_playwright() as p:
        for small in [False, True]:
            run(p, small)
        scale(p)
    print('Biblioteca OK · notebook, celular simulado e 100 manifestos sintéticos')
