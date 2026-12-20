"""Relógios controlados, Chromium e IndexedDB descartáveis, sem rede externa."""
import json
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from soma import launch, assets, url, answer, journal

base=url+'experimental/'


def sunday(page, first):
    games=[row['manifest'] for row in json.loads(assets[base+'catalogo.json'])['games']]
    return page.evaluate("""async ({games,first})=>{
      const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
      const {activeClock,activeTime}=await import('/sgpa/tempo.mjs');
      const {buildPlan}=await import('/sgpa/geral.mjs');
      const options={localProfile:crypto.randomUUID()};
      let c=await openExperimentalCore(options);
      await c.discover(games);
      let real=Date.parse('2026-12-13T23:15:00-03:00');
      const ids=[],events=[];
      for(const [i,g] of games.entries()){
        await c.activate(g.gameId);
        const id=await c.startBlock({date:'2026-12-13',gameId:g.gameId,disciplineId:g.disciplineId,
          contentId:g.contentIds[0],duration:300,target:300,reason:'Teste',type:'acquisition'});
        ids.push(id);
        const t=activeClock(null,real+(i===0?3600000:0),null,0,c.confirmedUntil());
        t.add(0,120000);
        real+=120000;
        await c.checkpoint(id,{exerciseId:'test',helpUsed:false,timing:t.evidence(120000)});
        await c.pauseSession(id);
      }
      c.close();
      c=await openExperimentalCore(options);
      for(const i of first?[0,1,2,3,4,5,6]:[1,2,3,4,5,6,0]){
        const id=ids[i],g=games[i];
        await c.resumeSession(id);
        const t=activeClock(null,real,c.draft(id).timing,0,c.confirmedUntil());
        const d=i===6?180000:130000;
        t.add(0,d);
        real+=d;
        const e={schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:id,
          gameId:g.gameId,gameVersion:g.gameVersion,disciplineId:g.disciplineId,
          contentId:g.contentIds[0],exerciseId:'test',score:1,maxScore:1,
          result:'correct',...t.evidence(d)};
        await c.record(e);
        events.push(e);
        await c.finishBlock(id,0);
      }
      const plan=now=>buildPlan({now,weekly:120,immediate:60,attempts:events,
        blocks:c.planning().blocks,activeIds:[],recommendations:[]});
      const sun=plan(new Date(real)),mon=plan(new Date(real+86400000));
      const intact=events.every(e=>JSON.stringify(e)===JSON.stringify(c.byContent(e.contentId)[0]));
      const result=[c.count(),intact,activeTime(events),sun.used,mon.used,sun.weeklyLeft,mon.weeklyLeft,sun.total,mon.total,sun.unassigned,mon.unassigned];
      c.close();
      return result;
    }""",dict(first=first,games=games))


def visibility(page,game,count,phase):
    page.goto(base+game+'.html')
    if count==36:
        page.click('#activate')
    page.click('#free')
    page.wait_for_selector('#eq' if game=='soma' else '#word')
    page.wait_for_function("!document.querySelector('main').inert && !document.querySelector('#pause').disabled")
    value=page.evaluate("""({count,phase,math})=>{
      let next=phase;
      function run(duration){
        const end=ms+duration;
        while(next<=end){ms=next;step();next+=period;}
        ms=end;
      }
      function hide(v){window.off=v;document.dispatchEvent(new Event('visibilitychange'))}
      for(let i=0;i<count;i++){
        run(1800000/count);
        hide(true);
        run(500);
        hide(false);
      }
      step();
      return document.querySelector(math?'#time':'#elapsed').textContent;
    }""",dict(count=count,phase=phase,math=game=='soma'))
    if game=="soma" and phase==10:
        page.keyboard.type(answer(page))
        expect(page.locator("#status")).to_contain_text("salva localmente")
        records=[e["args"][0] for e in journal(page) if e["action"]=="record"]
        assert len(records)==1 and records[0]["activeSeconds"]==1800
        assert len(records[0]["spansV1"])==2*count
    page.click('#end')
    page.wait_for_selector('#menu')
    return value


def run(p):
    with TemporaryDirectory() as folder:
        page=launch(p,folder)
        page.set_default_timeout(10000)
        assets[base+'clock.html']=b'<title>Ensaio</title>'
        page.goto(base+'clock.html')
        results=[sunday(page,first) for first in [False,True]]
        print('domingo',results)
        page.add_init_script("""
          window.ms=0;
          Object.defineProperty(performance,'now',{value:()=>ms});
          Object.defineProperty(document,'hidden',{get:()=>!!window.off});
          const original=window.setInterval;
          window.setInterval=(f,t,...args)=>{
            if(t===100||t===150){window.step=f;window.period=t;return 0;}
            return original(f,t,...args);
          };
        """)
        times=[]
        for game in ['soma','treino-silabas']:
            for n,phase in [(36,50),(450,50),(450,100),(450,10)]:
                value=visibility(page,game,n,phase)
                print(game,n,phase,value)
                times.append(value)
        page.goto(base+"soma.html")
        page.click("#free")
        page.wait_for_selector("#eq")
        page.evaluate("window.ms+=1000;step()")
        page.keyboard.type(answer(page))
        expect(page.locator("#status")).to_contain_text("salva localmente")
        page.click("#end")
        expect(page.locator("#budget")).to_contain_text("Saldo provisório")
        page.goto(base+"biblioteca.html")
        expect(page.locator("#suggestion")).to_contain_text("sem semana determinada")
        for game in ['silabas','proposicoes','constitucional','administrativo','informatica','mapas']:
            page.goto(base+'treino-'+game+'.html')
            expect(page.locator("#tasks")).to_contain_text("Saldo provisório · 1.801 s no histórico sem semana determinada")
        page.context.close()
        assert all(r==[7,True,1800,0,0,7200,7200,1800,1800,1800,1800] for r in results)
        assert all('1800.0 s' in value for value in times)


if __name__=='__main__':
    with sync_playwright() as p:
        run(p)
