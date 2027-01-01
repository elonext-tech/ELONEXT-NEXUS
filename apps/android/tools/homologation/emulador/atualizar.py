#!/usr/bin/env python3
"""Instala uma versão antiga, usa, instala a nova por cima e confere que nada se perdeu. Uso: atualizar.py ANTIGA.apk NOVA.apk

Só em emulador com root (imagem google_apis): lê o banco do aplicativo. Os dois APKs têm a mesma chave de teste. Emulador não é celular:
prova a troca de versão e a migração dos dados; não prova desempenho, voz nem o comportamento de cada fabricante.
"""
import os, re, shutil, sqlite3, subprocess, sys, tempfile, time, unicodedata
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import leituras

P = "tech.elonext.ai.homologacao"; CASA = "/data/data/" + P; CODIGO = P + "/tech.elonext.ai.app."
PEDIDOS = ["lembre que minha cor favorita é azul", "anota comprar pão e café", "cria uma tarefa revisar o contrato"]


def adb(*a, certo=True):
    r = subprocess.run(["adb", *a], capture_output=True, text=True, errors="replace", timeout=420)
    if certo and r.returncode: sys.exit(f"adb {' '.join(a)[:120]}: {r.stdout}{r.stderr}")
    return r.stdout


def instala(apk):
    r = subprocess.run(["adb", "install", "-r", "-g", apk], capture_output=True, text=True, errors="replace", timeout=420)
    print("instalar", os.path.basename(apk), (r.stdout + r.stderr).strip()[-300:]); return "Success" in r.stdout


def desiste(porque): print(adb("logcat", "-d", "-b", "crash", certo=False)[-4000:]); sys.exit(porque)


def pronta():
    """Espera o banco ter as tabelas: a primeira abertura num emulador pode passar de meio minuto."""
    for _ in range(30):
        if adb("shell", f"ls {CASA}/databases/elonext.db 2>/dev/null", certo=False).strip() and adb("shell", "pidof", P, certo=False).strip(): time.sleep(12); return
        time.sleep(3)
    desiste("o aplicativo não abriu")


def pacote(campo): m = re.search(campo + r"=(\S+(?: \d\d:\d\d:\d\d)?)", adb("shell", "dumpsys", "package", P)); return m and m.group(1)


def abre(): adb("shell", "monkey", "-p", P, "-c", "android.intent.category.LAUNCHER", "1", certo=False); pronta()


def tem_entrada(): return "Error" not in adb("shell", f"am start -W -n {CODIGO}TestEntry 2>&1", certo=False)


def pede(t):
    r = adb("shell", f"am start -W -n {CODIGO}TestEntry --es pedido '{t}' 2>&1", certo=False); time.sleep(10)
    if "Error" in r: desiste("a entrada de teste não abriu: " + r[-300:])


# ---- Versões sem TestEntry (até a 0.13.3): a prova usa a tela, como a pessoa. O teclado do ADB só escreve ASCII; a 0.13.3 entende estas frases.
A_MAO = [("lembre que minha cor favorita azul", "vou lembrar"), ("anota comprar pao e cafe", "Anotado"), ("cria uma tarefa revisar o contrato", "Tarefa criada")]
NOME, CHAMADO = "Bruno", "trovador"


def acha(o_que, serve, segundos=60):
    fim = time.monotonic() + segundos
    while True:
        adb("shell", "rm -f /data/local/tmp/tela.xml; uiautomator dump /data/local/tmp/tela.xml", certo=False)
        tela = leituras.nos(adb("shell", "cat /data/local/tmp/tela.xml", certo=False)); n = next((x for x in tela if x["pacote"] == P and serve(x)), None)
        if n: return n
        if time.monotonic() > fim: desiste(f"não achei {o_que}; na tela: " + " | ".join(x["texto"] or x["fala"] for x in tela if x["texto"] or x["fala"])[:600])


def toca(texto):
    """Os botões do passo podem estar abaixo da dobra: rola e procura de novo."""
    for _ in range(4):
        adb("shell", "uiautomator dump /data/local/tmp/tela.xml", certo=False)
        if any(x["texto"] == texto for x in leituras.nos(adb("shell", "cat /data/local/tmp/tela.xml", certo=False))): break
        adb("shell", "input swipe 500 1500 500 700 300"); time.sleep(1)
    n = acha("o botão " + texto, lambda x: x["texto"] == texto); adb("shell", f"input tap {n['x']} {n['y']}"); time.sleep(1.5)


def escreve(t):
    campo = lambda x: x["classe"] == "android.widget.EditText"
    n = acha("o campo de texto", campo); adb("shell", f"input tap {n['x']} {n['y']}"); time.sleep(1.5)
    adb("shell", "input keyevent 123; input text '" + t.replace(" ", "%s") + "'"); time.sleep(1)
    acha("o texto escrito: " + t, lambda x: campo(x) and t.strip().lower() in x["texto"].lower(), 20)


def usa_a_tela():
    """Primeira configuração até o fim, com nome e palavra de ativação escolhidos, e três pedidos escritos na conversa."""
    toca("Continuar"); escreve(", " + CHAMADO); fecha_teclado()
    for _ in range(3): toca("Continuar")
    escreve(NOME); fecha_teclado(); toca("Concluir"); time.sleep(3)
    for t, resposta in A_MAO:
        adb("shell", f"am start -W -n {CODIGO}MainActivity --es screen conversa"); time.sleep(2)
        escreve(t); toca("Enviar"); acha("a resposta a: " + t, lambda x: resposta in x["texto"], 90)


def fecha_teclado():
    if "mInputShown=true" in adb("shell", "dumpsys input_method", certo=False): adb("shell", "input keyevent 4"); time.sleep(1)


# ---- O que a pessoa guardou, por conteúdo
GUARDADO = {"memória": "SELECT entity, attribute, value FROM memories", "nota": "SELECT list, text FROM notes", "tarefa": "SELECT title, status FROM tasks",
            "conversa": "SELECT conversation, role, text FROM messages ORDER BY id"}
AJUSTES = ("setup_done", "voice_wake")
CONTEUDO = "conteudo"


def conteudo(b):
    import json
    existe = {t for (t,) in b.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    r = {k: [list(l) for l in b.execute(q)] if q.split(" FROM ")[1].split()[0] in existe else [] for k, q in GUARDADO.items()}
    p = b.execute("SELECT value FROM settings WHERE key='personality'").fetchone() if "settings" in existe else None
    nome = json.loads(p[0]).get("ownerTreatment") if p else None
    r["ajustes"] = [["nome da pessoa", nome]] if nome else []
    return r


def preferencias(xml):
    """Uma linha por ajuste; as palavras de ativação, uma por palavra, porque a versão nova pode reescrever a lista em outra ordem."""
    if not xml.strip().startswith("<?xml"): return []
    achados = [(n.get("name"), n.get("value") or n.text or "") for n in ET.fromstring(xml) if n.get("name") in AJUSTES]
    return [[k, parte.strip().lower()] for k, v in achados for parte in v.split(",") if parte.strip()]


def perdas(antes, depois):
    """Cada linha guardada antes tem de existir igual depois, tantas vezes quantas havia. Linhas novas são normais."""
    erros = []
    for k, linhas in antes.items():
        resto = list(depois.get(k, []))
        for l in linhas:
            if l in resto: resto.remove(l)
            else: erros.append(f"{k} mudou ou sumiu: {l}")
    return erros


def sem_acento(t): return unicodedata.normalize("NFD", t).encode("ascii", "ignore").decode().lower()


def copia_aberta(d):
    """O banco cifrado não se lê aqui: o APK de homologação deixa uma cópia aberta na pasta dele."""
    c = CASA + "/cache/copia-aberta.db"; adb("shell", "rm", "-f", c); adb("shell", f"am start -W -n {CODIGO}TestEntry --ez banco true 2>&1", certo=False)
    for _ in range(40):
        if "aberta" in adb("shell", f"ls {c} 2>/dev/null", certo=False): break
        time.sleep(1)
    else: print(adb("logcat", "-d", "-s", "ELX-BANCO:E", certo=False)[-2000:]); sys.exit("o aplicativo não deixou a cópia do banco cifrado")
    adb("pull", c, d + "/elonext.db"); adb("shell", "rm", "-f", c)


def cifrado(): return adb("shell", f"head -c 15 {CASA}/databases/elonext.db | od -An -c").split() != list("SQLite") + list("format") + ["3"]


def fotografa():
    """Linhas por tabela, versão do esquema e os textos guardados. O aplicativo é parado antes, para o banco estar inteiro."""
    adb("shell", "am", "force-stop", P); time.sleep(2); d = tempfile.mkdtemp(); tudo = {}
    try:
        fechado = cifrado()
        if fechado: copia_aberta(d); adb("shell", "am", "force-stop", P); time.sleep(1)
        for n in adb("shell", f"ls {CASA}/databases").split():
            if fechado and n.startswith("elonext.db"): continue
            if n.endswith(".db") or "-" in n: adb("pull", f"{CASA}/databases/{n}", d + "/" + n, certo=False)
        for n in sorted(os.listdir(d)):
            if not n.endswith(".db"): continue
            b = sqlite3.connect(d + "/" + n); b.text_factory = lambda x: x.decode(errors="replace")
            if b.execute("PRAGMA integrity_check").fetchone()[0] != "ok": sys.exit("banco corrompido: " + n)
            for (t,) in b.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%'").fetchall():
                tudo[n + ":" + t] = [" ".join(str(c) for c in l) for l in b.execute(f'SELECT * FROM "{t}"')]
            tudo[n + ":esquema"] = [str(b.execute("PRAGMA user_version").fetchone()[0])]
            if n == "elonext.db": tudo[CONTEUDO] = conteudo(b)
            b.close()
    finally: shutil.rmtree(d)
    tudo.setdefault(CONTEUDO, {}).setdefault("ajustes", []).extend(preferencias(adb("shell", f"cat {CASA}/shared_prefs/elonext.xml", certo=False)))
    return tudo


def ajustes_da_pessoa():
    """Configuração feita, nomes de ativação, velocidade da voz e cápsula escolhidos: no arquivo de ajustes, com o aplicativo parado, como as telas gravam."""
    adb("shell", "am", "force-stop", P); time.sleep(1); arq = CASA + "/shared_prefs/elonext.xml"; dono = adb("shell", "stat -c %u:%g " + arq).strip()
    novos = {"setup_done": '<boolean name="setup_done" value="true" />', "voice_wake": '<string name="voice_wake">Elonext, Zeca, ' + CHAMADO + '</string>', "voice_speed": '<float name="voice_speed" value="1.15" />',
             "voice_speak": '<boolean name="voice_speak" value="true" />', "learning_paused": '<boolean name="learning_paused" value="true" />'}
    x = adb("shell", "cat " + arq)
    for k in novos: x = re.sub(r'\s*<\w+ name="' + k + r'"(?:[^>]*/>|.*?</\w+>)', "", x)
    with tempfile.NamedTemporaryFile("w", suffix=".xml", encoding="utf-8", delete=False) as f: f.write(x.replace("</map>", "".join(novos.values()) + "</map>"))
    adb("push", f.name, arq); os.remove(f.name); adb("shell", f"chown {dono} {arq}; chmod 660 {arq}; restorecon {arq}")


def todos_os_ajustes():
    """Cada ajuste de cada arquivo do aplicativo, pelo nome."""
    r = {}
    for n in adb("shell", f"ls {CASA}/shared_prefs").split():
        x = adb("shell", f"cat {CASA}/shared_prefs/{n}", certo=False)
        if x.strip().startswith("<?xml"):
            for e in ET.fromstring(x): r[n[:-4] + ":" + e.get("name")] = sorted(i.text or "" for i in e) if e.tag == "set" else e.get("value") or e.text or ""
    return r


def relogio(v): return isinstance(v, str) and re.fullmatch(r"1[6-9]\d{11}", v) is not None


def main():
    antiga, nova = sys.argv[1:]; adb("root", certo=False); time.sleep(3); adb("wait-for-device"); adb("uninstall", P, certo=False); adb("logcat", "-c", certo=False)
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    if not instala(antiga): sys.exit("a versão antiga não instalou")
    abre(); entrada = tem_entrada(); print("dados criados", "pela entrada de teste" if entrada else "pela tela: esta versão não tem a entrada de teste")
    if entrada: ajustes_da_pessoa(); abre(); [pede(t) for t in ["me chama de " + NOME, *PEDIDOS]]
    else: usa_a_tela()
    antes, ajustes, nasceu, de = fotografa(), todos_os_ajustes(), pacote("firstInstallTime"), pacote("versionName")
    guardado = lambda f: [t for t in ("azul", "pao", "contrato") if any(t in sem_acento(l) for k, ls in f.items() if k != CONTEUDO and not re.search("history|message|event|diag", k) for l in ls)]
    print("antes:", de, {k: len(v) for k, v in antes.items() if v and k != CONTEUDO}); tinha = guardado(antes)
    if not tinha: desiste("a versão antiga não guardou nada: a prova não valeria")
    print("guardado antes:", antes[CONTEUDO]); vazio = [k for k in (*GUARDADO, "ajustes") if not antes[CONTEUDO].get(k)]
    if not entrada and (vazio or not {("nome da pessoa", NOME), ("setup_done", "true")} <= {tuple(x) for x in antes[CONTEUDO]["ajustes"]} or not any(CHAMADO in str(x[1]) for x in antes[CONTEUDO]["ajustes"])):
        desiste("a versão antiga não guardou tudo o que a prova compara; vazio: " + str(vazio))
    if not instala(nova): desiste("FALHOU: a versão nova não instala por cima")
    abre(); pede("qual é a minha cor favorita"); depois, agora, para = fotografa(), todos_os_ajustes(), pacote("versionName"); erros = []
    print("depois:", para, {k: len(v) for k, v in depois.items() if v and k != CONTEUDO})
    if pacote("firstInstallTime") != nasceu: erros.append("o Android tratou como instalação nova")
    if de == para: erros.append("a versão não mudou")
    if not cifrado(): erros.append("o banco continua aberto")
    if "elonext.db.aberto" in adb("shell", f"ls {CASA}/databases"): erros.append("o banco aberto ficou guardado depois da segunda abertura")
    for t in tinha:
        if t not in guardado(depois): erros.append("sumiu o que falava de " + t)
    print("guardado depois:", depois[CONTEUDO]); erros += perdas(antes[CONTEUDO], depois[CONTEUDO])
    # O que as provas de cima não nomeiam: toda linha de toda tabela e todo ajuste. O que a versão nova muda de propósito aparece aqui para ser lido.
    for k, v in antes.items():
        if k == CONTEUDO: continue
        resto = list(depois.get(k, [])); foi = [l for l in v if not (l in resto and (resto.remove(l) or True))]
        if foi: print(f"tabela {k}: {len(v)} linhas antes, {len(depois.get(k, []))} depois; {len(foi)} não estão iguais; a primeira: {foi[0][:160]}")
    for k, v in ajustes.items():
        if k not in agora: erros.append("ajuste sumiu: " + k)
        elif agora[k] != v and not (relogio(v) and relogio(agora[k])): print("ajuste diferente:", k, str(v)[:80], "→", str(agora[k])[:80])
    print(f"ajustes: {len(ajustes)} antes, {sum(agora.get(k) == v for k, v in ajustes.items())} iguais depois")
    queda = [l for l in adb("logcat", "-d", "-b", "crash", certo=False).splitlines() if P in l]
    if queda: erros.append("caiu: " + queda[0][:200])
    if not adb("shell", "pidof", P, certo=False).strip(): abre()
    if not adb("shell", "pidof", P, certo=False).strip(): erros.append("não fica aberto")
    if erros: print(adb("logcat", "-d", "-b", "crash", certo=False)[-3000:]); sys.exit("FALHOU: " + "; ".join(erros))
    print(f"PASSOU: {de} → {para}, iguais antes e depois: {', '.join(f'{len(v)} em {k}' for k, v in antes[CONTEUDO].items())}")


if __name__ == "__main__": main()
