"""Executar com python3 tests/migracao.py em perfil descartável."""
import hashlib
import json
import tempfile
import shutil
from pathlib import Path
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright
from persistencia import connect, rejected
import persistencia
import http.server
import threading
from functools import partial


def fixture():
    day = "2001-02-03"
    statuses = dict(soma="ativo", subtracao="arquivado", multiplicacao="arquivado",
                    divisao="arquivado", operacoes="inativo")
    task = dict(op="soma", gameId="soma", minutes=5, reason="Teste", done=2)
    data = dict(version=1, goal=60, days=7, selected=5, statuses=statuses,
                enabled={k: v == "ativo" for k, v in statuses.items()},
                plan=dict(id="123", date=day, minutes=5, tasks=[task]), items={}, events=[])
    # Distribuição artificial de acertos consecutivos por exercício.
    for op, symbol, hits, errors, cents in [
        ("soma", "+", [3]*15+[2]*3, 8, 200),
        ("subtracao", "−", [3]*3+[1, 0], 10, 122),
        ("multiplicacao", "×", [4]*5, 0, 703),
        ("divisao", "÷", [2]*7+[1], 15, 240),
    ]:
        for i, n in enumerate(hits):
            a, b = divmod(i, 10)
            if op == "subtracao":
                a = 10
            if op == "divisao":
                a, b = i, 2
            key = f"{op}:{a}:{b}"
            failures = errors if i == len(hits)-1 else 0
            for j in range(failures + n):
                at = 981198000000 + 10000 * len(data["events"])
                game = "operacoes" if op == "divisao" and i >= 4 else op
                data["events"].append(dict(id=key, op=op, gameId=game,
                    label=f"{a*b if op == 'divisao' else a} {symbol} {b}",
                    ok=j >= failures, seconds=cents/100, at=at, day=day))
            if failures + n:
                data["items"][key] = dict(stage=int(n >= 3), hits=min(3, n), errors=failures,
                                         due="2001-02-04" if n >= 3 else day, last=at)
    # Duas respostas idênticas devem manter identidades distintas pela posição.
    data["events"][2] = data["events"][1].copy()
    data["events"][0]["seconds"] += 0.08
    return data


def run(page):
    connect(page)
    data = fixture()
    text = json.dumps(data)
    page.evaluate("s=>window.source=s", text)
    page.evaluate("""() => {
      let count=0;
      const add=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(row) {
        if (++count===65) {
          IDBObjectStore.prototype.add=add;
          throw Error('interrupção');
        }
        return add.call(this,row);
      };
    }""")
    rejected(page, "core.migrateV21(source)", "interrupção")
    log = "async()=>JSON.parse(JSON.parse(await core.exportBackup()).payload).entries"
    assert page.evaluate(log) == []
    assert page.evaluate("core.migrateV21(source)") == 130
    page.reload()
    connect(page)
    before = page.evaluate(log)
    batch = before[0]["args"][0]
    assert batch["snapshot"] == data and batch["source"] == hashlib.sha256(text.encode()).hexdigest()
    events = [row["args"][0] for row in before[1:]]
    assert page.evaluate("core.count()") == len(events) == len({a["attemptId"] for a in events}) == 129
    assert len({a["exerciseId"] for a in events}) == 36
    assert sum(a["score"] for a in events) == 96
    assert sum(round(a["activeSeconds"]*100) for a in events) == 35508
    assert sum(i["stage"] >= 1 for i in data["items"].values()) == 23
    for i, a in enumerate(events):
        e = data["events"][i]
        assert a["legacy"]["original"] == e and a["exerciseId"] == e["id"]
        assert a["score"] == int(e["ok"]) and a["activeSeconds"] == e["seconds"]
        assert datetime.fromisoformat(a["occurredAt"].replace("Z","+00:00")) == datetime.fromtimestamp(e["at"]/1000, timezone.utc)
        assert not {"bloom","skillId","helpUsed","errorTags"}.intersection(a)
    for _ in range(2):
        assert page.evaluate("s=>core.migrateV21(s)", text) == 0
    for bad, error in [(text[:-1], "SyntaxError"), (dict(data, version=2), "Formato"),
                       (dict(data, items={}), "Evento"), (dict(data, plan={}), "Plano"),
                       (dict(data, goal=30), "Conflito"),
                       (dict(data, events=data["events"][:-1]+[dict(data["events"][-1], seconds=-1)]), "Evento")]:
        page.evaluate("s=>window.bad=s", bad if isinstance(bad,str) else json.dumps(bad))
        rejected(page, "core.migrateV21(bad)", error)
        assert page.evaluate(log) == before
    assert page.evaluate("""async()=>{
      const target=await openCore({restoreLab:true});
      await target.importBackup(await core.exportBackup());
      const count=target.count();
      target.close();
      return count;
    }""") == 129
    print("Migração, reabertura, 2 reenvios, rollback, conflitos e restauração OK")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as profile, sync_playwright() as p:
        public = Path(profile) / "site"
        shutil.copytree(persistencia.root / "sgpa", public / "sgpa")
        shutil.copy(persistencia.root / "sgpa_teste_protocolo.html", public)
        handler = partial(http.server.SimpleHTTPRequestHandler, directory=public)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            persistencia.url = f"http://127.0.0.1:{server.server_port}/"
            threading.Thread(target=server.serve_forever, daemon=True).start()
            page = persistencia.launch(p, profile)
            run(page)
            page.context.close()
            server.shutdown()
