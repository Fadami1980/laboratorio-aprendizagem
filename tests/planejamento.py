"""G01–G03 em perfis descartáveis. Relógio acelerado para o limite do bloco."""
import tempfile
from playwright.sync_api import expect, sync_playwright
from soma import launch, answer, journal


def run(p, profile, mobile):
    page = launch(p, profile, mobile)
    find = page.locator
    expect(find('#task')).to_contain_text('Ative')
    expect(find('#startTask')).to_be_hidden()
    page.click('#activate')
    expect(find('#task')).to_contain_text('sem avaliação')
    for minutes in [5, 15, 30, 60, 120]:
        page.fill('#immediate', str(minutes))
        page.click('#replan')
        expect(find('#task')).to_contain_text('Soma · 5 min')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.fill('#weekly', '0')
    page.click('#replan')
    expect(find('#task')).to_contain_text('Nenhuma tarefa')
    page.select_option('#scope', 'discipline')
    page.fill('#weekly', '10')
    page.fill('#immediate', '1')
    page.click('#replan')
    expect(find('#task')).to_contain_text('Soma · 1 min')
    page.click('#startTask')
    expect(find('#play')).to_be_visible()
    page.wait_for_timeout(250)
    page.keyboard.type(answer(page))
    expect(find('#status')).to_contain_text('salva localmente')
    page.click('#end')
    expect(find('#progress')).to_contain_text('Interrompida')
    page.clock.install()
    page.reload()
    expect(find('#scope')).to_have_value('discipline')
    expect(find('#progress')).to_contain_text('Interrompida')
    page.click('#startTask')
    expect(find('#play')).to_be_visible()
    page.clock.run_for(61000)
    expect(find('#progress')).to_contain_text('Concluída')
    page.select_option('#scope','general')
    page.fill('#immediate','30')
    page.click('#replan')
    expect(find('#task')).to_contain_text('Nenhuma tarefa')
    expect(find('#budget')).to_contain_text('Saldo semanal · 10 min')
    expect(find('#budget')).to_contain_text('Saldo provisório · 60 s no histórico sem semana determinada')
    page.select_option('#scope','free')
    page.click('#replan')
    expect(find('#startTask')).to_have_text('Abrir treino livre')
    page.click('#startTask')
    expect(find('#mode')).to_contain_text('Livre')
    page.keyboard.type(answer(page))
    expect(find('#status')).to_contain_text('salva localmente')
    page.click('#end')
    expect(find('#progress')).to_contain_text('Concluída')
    rows = journal(page)
    assert len([r for r in rows if r['action']=='record']) == 2
    assert len([r for r in rows if r['action']=='finishBlock']) == 2
    page.context.close()
    print('G01–G03 OK', 'móvel' if mobile else 'notebook')


if __name__ == '__main__':
    with sync_playwright() as p:
        for mobile in [False,True]:
            with tempfile.TemporaryDirectory() as profile:
                run(p,profile,mobile)
