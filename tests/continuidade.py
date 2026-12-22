"""C05 em Chromium. Altera somente respostas HTTP simuladas em memória."""
import json
import tempfile
from playwright.sync_api import sync_playwright, expect
from soma import answer, assets, journal, launch, url

base = url+'experimental/'
index = base+'catalogo.json'


def scenario(p, filename, selector):
    with tempfile.TemporaryDirectory() as folder:
        page = launch(p, folder)
        page.set_default_timeout(10000)
        location = base+filename
        original = assets[index]
        html = assets[location]
        catalog = json.loads(original)
        row = next(r for r in catalog['games'] if r['file']==filename)
        game = row['manifest']['gameId']
        metrics = page.locator('#metrics')
        library = base+'biblioteca.html'

        def records():
            return [r['args'][0] for r in journal(page) if r['action']=='record']

        def play():
            page.click('#free')
            if selector:
                page.click(selector)
                page.click('#submit')
            else:
                page.wait_for_selector('#eq')
                page.keyboard.type(answer(page))
            expect(page.locator('#status')).to_contain_text('salva localmente')
            page.click('#end')
            expect(page.locator('#menu')).to_be_visible()

        def archive(game_id):
            page.goto(library)
            card = page.locator('#games [data-game="'+game_id+'"]')
            card.get_by_role('button',name='Arquivar',exact=True).click()
            expect(card.locator('strong')).to_have_text('arquivado')

        try:
            page.goto(location)
            page.click('#activate')
            play()
            first = records()
            assert len(first)==1
            progress = metrics.text_content()
            archive(game)
            new_id = 'outro.'+game
            row['manifest']['gameId'] = new_id
            assets[index] = json.dumps(catalog).encode()
            assets[location] = html.replace(game.encode(),new_id.encode())
            page.goto(location)
            page.click('#activate')
            expect(metrics).to_contain_text('Não avaliado neste jogo')
            initial = metrics.text_content()
            assert initial!=progress
            assert records()==first
            play()
            after = records()
            assert len(after)==2 and after[:1]==first and after[1]['gameId']==new_id
            assert metrics.text_content()!=initial
            archive(new_id)
            assets[index],assets[location] = original,html
            page.goto(location)
            page.click('#activate')
            expect(metrics).to_have_text(progress)
            row['manifest'].update(gameId=game,gameVersion='1.0.1')
            assets[index] = json.dumps(catalog).encode()
            assets[location] = html.replace(b'1.0.0',b'1.0.1')
            page.reload()
            page.click('#activate')
            expect(metrics).to_have_text(progress)
            assert records()==after
            print(filename,'OK')
        finally:
            assets[index],assets[location] = original,html
            page.context.close()


def incompatible(p):
    # E52-01. Mesmo catálogo e HTML adulterados não autorizam reutilizar o avaliador.
    with tempfile.TemporaryDirectory() as folder:
        page=launch(p,folder)
        original=assets[index]
        for name in ['constitucional','administrativo','informatica','mapas']:
            filename='treino-'+name+'.html'
            location=base+filename
            html=assets[location]
            try:
                for key in ['gameId','evaluationProfile']:
                    catalog=json.loads(original)
                    m=next(r['manifest'] for r in catalog['games'] if r['file']==filename)
                    prior=m[key]
                    m[key]='outro.'+prior
                    assets[index]=json.dumps(catalog).encode()
                    assets[location]=html.replace(prior.encode(),m[key].encode())
                    page.goto(location)
                    expect(page.locator('#status')).to_contain_text('Manifesto incompatível')
                    expect(page.locator('#menu')).to_be_hidden()
                    assert not any(r['action']=='record' for r in journal(page))
            finally:
                assets[index],assets[location]=original,html
        page.context.close()
        print('E52-01 · quatro perfis recusaram ID e avaliador incompatíveis')


if __name__=='__main__':
    with sync_playwright() as p:
        scenario(p,'soma.html',None)
        scenario(p,'treino-silabas.html','#choices button:nth-child(3)')
        scenario(p,'treino-proposicoes.html','#choices button:first-of-type')
        incompatible(p)
