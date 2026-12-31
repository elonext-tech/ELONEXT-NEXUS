#!/usr/bin/env python3
"""Chamar pelo nome com som de verdade no microfone do Android emulado: minimizado, bloqueado, fora dos recentes e depois de fechar o GHOST ONE.

  chamados.py falas PASTA    grava as falas de teste (precisa de piper-tts; as três vozes nunca treinaram o detector)

As provas entram no roteiro.py. Cada uma chama 20 vezes e a meta é acertar 19. As vozes são sintéticas e o celular é emulado: prova o caminho
do som até a resposta, não o acerto com pessoas nem no aparelho.
"""
import array, base64, hashlib, json, math, os, re, subprocess, sys, time, urllib.request, wave

VEZES, META = 20, 19
VOZES = {"faber": "75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc", "cadu": "d5a662e3f606d5a49dd29ba9ce90c304ae45dd9543f8b0c773bcb0de282499de",
         "jeff": "82ddcdb01a0342f078bd89ce2815eda27185818d15e15f06fb9a72ac3bce94e1"}
FONTE = "https://huggingface.co/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/pt/pt_BR/%s/medium/pt_BR-%s-medium.onnx"
# Nome, como a voz o lê e, em metade das vezes, o pedido na mesma frase. Escolhidos antes de medir; nenhum saiu por ter falhado.
NOMES = [("Elonext", "Elo Next"), ("Jarvis", "Djárvis"), ("Nina", "Nina"), ("Zeca", "Zeca")]
ORDENS = ["que horas são?", "que dia é hoje?", "quanto é doze mais oito?"]
CHAMADOS = [(list(VOZES)[n % 3], *NOMES[n % 4], ORDENS[n % 3] if n % 8 >= 4 else "") for n in range(VEZES)]
GRAVADO = "Tobias"      # fora da lista dos prontos: só desperta depois de gravado três vezes
COMUNS = ["Ontem eu fui no mercado comprar arroz, feijão e um pouco de carne para o almoço de domingo.", "O próximo jogo é sábado à tarde e a gente vai assistir na casa da minha tia.",
          "Você viu a previsão do tempo? Disseram que vai chover a semana inteira na cidade.", "Ela esqueceu a chave em cima da mesa e teve que voltar correndo antes do trabalho.",
          "Depois do café, o menino foi brincar na rua com os amigos até escurecer.", "Preciso trocar o pneu do carro, pagar a conta de luz e buscar o remédio na farmácia.",
          "A professora pediu um trabalho sobre os rios do Brasil para a próxima segunda-feira.", "Liguei três vezes, mas ninguém atendeu; deixei um recado com o porteiro do prédio."]


def arquivo(n): return "chamado-%02d.wav" % n


def falas(pasta):
    from piper import PiperVoice, SynthesisConfig
    os.makedirs(pasta, exist_ok=True); prontas = {}
    for v, soma in VOZES.items():
        d = os.path.join(pasta, "pt_BR-%s-medium.onnx" % v)
        for fim in ("", ".json"):
            if not os.path.isfile(d + fim): urllib.request.urlretrieve(FONTE % (v, v) + fim, d + fim)
        if hashlib.sha256(open(d, "rb").read()).hexdigest() != soma: raise SystemExit("SHA-256 diferente do esperado: " + v)
        prontas[v] = PiperVoice.load(d)

    def grava(nome, voz, texto, ritmo=1.0):
        partes = list(prontas[voz].synthesize(texto, SynthesisConfig(length_scale=1 / ritmo)))
        import array
        som = array.array("h", b"".join(p.audio_int16_bytes for p in partes)); pico = max(1, max(abs(x) for x in som))
        som = array.array("h", (int(x * 9000 / pico) for x in som))        # voz comum a um passo do celular, não no limite do microfone
        with wave.open(os.path.join(pasta, nome), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(partes[0].sample_rate); w.writeframes(som.tobytes())
    for n, (voz, _, dito, ordem) in enumerate(CHAMADOS): grava(arquivo(n), voz, dito + (", " + ordem if ordem else "."), (1.0, 0.9, 1.1)[n % 3])
    for n, t in enumerate(COMUNS): grava("comum-%d.wav" % n, list(VOZES)[n % 3], t)
    for n in range(VEZES): grava("gravado-%02d.wav" % n, "faber", GRAVADO + ("." if n % 4 != 3 else ", que horas são?"), (1.0, 0.95, 1.05)[n % 3])
    for n in range(3): grava("ensino-%d.wav" % n, "faber", GRAVADO + ".", (1.0, 0.93, 1.07)[n])
    for n, t in enumerate(("sai da tela", "pode descansar")): grava("sai-%d.wav" % n, "faber", t + ".")
    print("falas prontas em", pasta, flush=True)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "falas": raise SystemExit(__doc__)
    falas(sys.argv[2]); raise SystemExit

import leituras as L
from aparelho import CODIGO, PACOTE, Falha, SemProva


def registrar(prova, exigir, escutar, pronto, desligar):
    """As provas usam as peças do roteiro, que as chama na ordem em que estão aqui."""

    def tocar(a, nome):
        """No microfone emulado, por cima do chiado da sala. Volta quando o som acabou."""
        if getattr(a, "direto", None): return a.direto(os.path.join(a.falas, nome))
        subprocess.run(["paplay", "--device=sala", os.path.join(a.falas, nome)], check=True, timeout=60)

    def microfone_direto():
        """O próprio emulador recebe o som do microfone, sem a placa de som do computador. O contrato vem junto com ele, no SDK."""
        import importlib, random, sys, tempfile
        import grpc
        from grpc_tools import protoc
        import grpc_tools
        origem, casa = os.path.join(os.environ["ANDROID_HOME"], "emulator", "lib"), tempfile.mkdtemp()
        if protoc.main(["", "-I" + origem, "-I" + os.path.join(os.path.dirname(grpc_tools.__file__), "_proto"), "--python_out=" + casa, "--grpc_python_out=" + casa, "emulator_controller.proto"]): raise RuntimeError("o contrato do emulador não compilou")
        sys.path.append(casa); P, G = importlib.import_module("emulator_controller_pb2"), importlib.import_module("emulator_controller_pb2_grpc")
        central, sorte = G.EmulatorControllerStub(grpc.insecure_channel("127.0.0.1:8554")), random.Random(7)
        def tocar_direto(arquivo):
            with wave.open(arquivo) as w: taxa, canais = w.getframerate(), w.getnchannels(); x = array.array("h", w.readframes(w.getnframes()))[::canais]
            chiado = lambda n: array.array("h", (sorte.randint(-120, 120) for _ in range(n)))
            x = chiado(taxa // 2) + array.array("h", (max(-32768, min(32767, v + c)) for v, c in zip(x, chiado(len(x))))) + chiado(taxa * 3 // 10)
            formato, passo = P.AudioFormat(samplingRate=taxa, channels=P.AudioFormat.Mono, format=P.AudioFormat.AUD_FMT_S16), taxa // 50
            def pedacos():
                comeco = time.monotonic()
                for k in range(0, len(x), passo):
                    time.sleep(max(0, comeco + k / taxa - time.monotonic())); yield P.AudioPacket(format=formato, timestamp=int(time.time() * 1e6), audio=x[k:k + passo].tobytes())
            central.injectAudio(pedacos(), timeout=60)
        return tocar_direto

    def nomes(a, lista):
        """As palavras de ativação, no arquivo de ajustes do aplicativo parado: o mesmo que a tela dos nomes grava."""
        arq = "/data/data/" + PACOTE + "/shared_prefs/elonext.xml"
        a.sh("am", "force-stop", PACOTE); time.sleep(1)
        x = a.sh("cat", arq); dono = a.sh("stat", "-c", "%u:%g", arq).strip()
        x = re.sub(r'\s*<string name="voice_wake">.*?</string>', "", x).replace("</map>", '<string name="voice_wake">%s</string></map>' % lista)
        local = os.path.join(a.atual, "ajustes.xml")
        with open(local, "w", encoding="utf-8") as f: f.write(x)
        a.adb("push", local, arq); a.sh("chown", dono, arq); a.sh("chmod", "660", arq); a.sh("chcon", a.sh("stat", "-c", "%C", "/data/data/" + PACOTE).strip(), arq); os.remove(local)

    def anotado(a, desde):
        """O que a sonda viu desde aquele instante do aparelho: (hora, evento, texto)."""
        r = []
        for l in a.registro("-s", "ELX-PROVA:I").splitlines():
            m = re.match(r"\s*(\d+\.\d+)", l); i = l.find("{")
            if not m or i < 0 or float(m[1]) < desde: continue
            try: j = json.loads(l[i:])
            except ValueError: continue
            r.append((float(m[1]), j.get("evento"), j.get("texto") or ""))
        return r

    def agora(a): return float(a.sh("date", "+%s.%N").strip()[:14])
    def abriu(ev): return next((h for h, e, t in ev if e == "estado" and t == "conversa aberta"), None)

    def descansar(a):
        """Fecha a conversa como o toque na cápsula e espera voltar a aguardar o nome, calado."""
        a._sonda("--es", "encerra", "1")
        calmo = lambda: (lambda e: e["continua"] and e["microfone"] and not e["conversa"] and not e["falando"])(a.estado())
        if not a.esperar(calmo, 40, 0.4): raise Falha("não voltou a esperar o nome: " + json.dumps(a.estado(), ensure_ascii=False))
        time.sleep(1.2)

    def chamar(a, som, espera=9):
        """Toca a fala e diz quando a conversa abriu, contado do fim do som, e o que veio depois."""
        desde = agora(a); tocar(a, som); fim = agora(a)
        ev = a.esperar(lambda: (lambda x: x if abriu(x) else None)(anotado(a, desde)), espera, 0.3) or anotado(a, desde)
        h = abriu(ev)
        return {"som": som, "ouviu": h is not None, "ms": None if h is None else round((h - fim) * 1000), "desde": desde}

    def preparar(a, lista="Elonext, Jarvis, Nina, Zeca", com_som=True):
        if not a.falas: raise SemProva("sem as falas de teste")
        if com_som and not getattr(a, "som", False): raise SemProva("o som não chegou ao microfone emulado, ou som_no_microfone não rodou antes")
        pronto(a); nomes(a, lista); a.acordar(); a.abrir(); time.sleep(2); escutar(a)
        a._sonda("--es", "vigia", "1"); a.sh("cmd", "media_session", "volume", "--stream", "3", "--set", "8")
        if not a.esperar(lambda: a.estado()["ouve_o_nome"], 30): raise Falha("o detector de nomes não abriu")

    def rodada(a, nome, sons, antes=None, depois=None):
        """As 20 tentativas. Em todas, o serviço e o microfone têm de estar abertos antes do chamado."""
        linhas, certos, tempos = [], 0, []
        for n, som in enumerate(sons):
            if antes: antes(n)
            exigir(a.servico() and a.microfone() == "aberto", "%s: antes da tentativa %d o microfone estava %s" % (nome, n + 1, a.microfone()))
            r = chamar(a, som); certos += r["ouviu"]
            if r["ouviu"]:
                tempos.append(r["ms"])
                if depois: r.update(depois(n, r) or {})
            linhas.append(r); print("   ", nome, n + 1, json.dumps({k: v for k, v in r.items() if k != "desde"}, ensure_ascii=False), flush=True)
            descansar(a)
        a.anotar(nome.replace(" ", "-") + ".json", json.dumps(linhas, ensure_ascii=False, indent=1))
        a.medidas["chamado " + nome] = {"certos": certos, "de": len(sons), "p50_ms": L.percentil(tempos, 50), "p95_ms": L.percentil(tempos, 95)}
        return certos, "%d de %d; do fim da fala até abrir a conversa: metade em até %s ms, 95%% em até %s ms" % (certos, len(sons), L.percentil(tempos, 50), L.percentil(tempos, 95)), linhas

    def julgar(certos, texto):
        exigir(certos >= META, texto + "; a meta é %d de %d" % (META, VEZES)); return texto
    TODOS = [arquivo(n) for n in range(VEZES)]

    def capsula(a, segundos=6): return bool(a.esperar(lambda: (a.capsula() or {"visivel": False})["visivel"], segundos, 0.4))
    def sem_capsula(a, segundos=12): return bool(a.esperar(lambda: not (a.capsula() or {"visivel": False})["visivel"], segundos, 0.4))

    def ouvido(a, nome):
        """Toca e grava ao mesmo tempo: (pico, volume médio nas partes altas, quanto o gravado acompanha o tocado)."""
        casa = "/data/data/" + PACOTE + "/files/prova.pcm"; a._sonda("--ei", "grava", "6"); time.sleep(1); tocar(a, nome); time.sleep(6)
        local = os.path.join(a.atual, "ouvido.pcm"); a.adb("pull", casa, local)
        if not os.path.exists(local): return 0, 0, 0.0, b""
        with open(local, "rb") as f: cru = f.read()
        v = array.array("h", cru[:len(cru) // 2 * 2]); onda = lambda x, taxa: [math.sqrt(sum(k * k for k in x[n:n + taxa // 50]) / (taxa // 50)) for n in range(0, len(x) - taxa // 50, taxa // 50)]
        with wave.open(os.path.join(a.falas, nome)) as w: taxa, canais = w.getframerate(), w.getnchannels(); fonte = onda(array.array("h", w.readframes(w.getnframes()))[::canais], taxa)
        meu, melhor = onda(v, 16000), 0.0
        for d in range(max(1, len(meu) - len(fonte))):
            x, y = fonte, meu[d:d + len(fonte)]; mx, my = sum(x) / len(x), sum(y) / max(1, len(y))
            q = math.sqrt(sum((k - mx) ** 2 for k in x) * sum((k - my) ** 2 for k in y)); melhor = max(melhor, sum((k - mx) * (l - my) for k, l in zip(x, y)) / q if q else 0)
        return max(map(abs, v), default=0), round(sorted(meu)[len(meu) * 9 // 10]) if meu else 0, round(melhor, 2), cru

    @prova("O microfone emulado entrega a fala tocada nele")
    def som_no_microfone(a):
        preparar(a, com_som=False); a.vizinho(); visto = []
        for vez, antes in (("como ligou", None), ("depois de hostmicon", ("emu", "avd", "hostmicon")), ("direto no emulador", None)):
            if vez.startswith("direto"):
                try: a.direto = microfone_direto()
                except Exception as e: visto.append("direto: " + str(e)[:200]); break
            if antes: print("   ", a.adb(*antes).strip(), flush=True); time.sleep(2)
            try: pico, alto, igual, cru = ouvido(a, "chamado-00.wav")
            except Exception as e: visto.append("%s: %s" % (vez, str(e)[:300])); continue
            visto.append("%s: pico %d, volume %d, semelhança %.2f" % (vez, pico, alto, igual)); print("   ", visto[-1], flush=True)
            print("SOM " + base64.b64encode(cru).decode(), flush=True)
            for c in (("list", "short", "source-outputs"), ("list", "short", "sink-inputs"), ("list", "source-outputs")): print("   ", c, subprocess.run(["pactl", *c], capture_output=True, text=True).stdout.strip()[:1500].replace("\n", " / "), flush=True)
            if igual >= 0.7 and pico > 1000: a.som = True; return "; ".join(visto)
        raise SemProva("; ".join(visto) + ". Sem som comprovado, os chamados não provam nada")

    @prova("Chamado pelo nome, minimizado, 20 vezes")
    def chamado_minimizado(a):
        preparar(a); a.vizinho(); a.foto("esperando"); escondida = sem_capsula(a); vistas, respostas = [], []

        def depois(n, r):
            vistas.append(capsula(a)); n == 0 and a.foto("chamado"); ordem = CHAMADOS[n][3]
            if not ordem: return {"capsula": vistas[-1]}
            resposta = a.esperar(lambda: next((t for _, e, t in anotado(a, r["desde"]) if e == "resposta"), None), 25, 0.5)
            ouvido = next((t for _, e, t in anotado(a, r["desde"]) if e == "ouviu"), None); respostas.append(bool(resposta))
            return {"capsula": vistas[-1], "escreveu": ouvido, "resposta": (resposta or "")[:90]}
        certos, texto, _ = rodada(a, "minimizado", TODOS, depois=depois)
        exigir(escondida, "a cápsula estava na tela antes do chamado"); exigir(all(vistas), "a cápsula não apareceu em %d chamados" % vistas.count(False))
        return julgar(certos, texto + "; cápsula escondida antes e à vista em todos; pedido na mesma frase respondido em %d de %d, com o reconhecedor pequeno de teste" % (sum(respostas), len(respostas)))

    @prova("Chamado pelo nome, com o GHOST ONE fechado antes, 20 vezes")
    def chamado_sem_ghost(a):
        preparar(a); a.vizinho(); falhas = []; modos = {"toque": 0, "voz": 0}

        def antes(n):
            """Chama, fecha a cápsula (por voz ou pelo toque nela) e confere que o microfone ficou."""
            r = chamar(a, arquivo(1))
            if not r["ouviu"]: r = chamar(a, arquivo(1))
            if not r["ouviu"] or not capsula(a): descansar(a); return
            por_voz = n % 2 == 1
            a.esperar(lambda: not a.estado()["falando"], 10, 0.3); time.sleep(0.6)      # falando, o toque só cala
            if por_voz: tocar(a, "sai-%d.wav" % (n // 2 % 2))
            else:
                m = a.capsula()["moldura"]; a.sh("input", "tap", (m[0] + m[2]) // 2, (m[1] + m[3]) // 2)
            if sem_capsula(a, 15): modos["voz" if por_voz else "toque"] += 1
            else: falhas.append("%d por %s" % (n + 1, "voz" if por_voz else "toque"))
            for _ in range(3):
                if not (a.servico() and a.microfone() == "aberto"): raise Falha("fechar o GHOST ONE por %s parou a escuta" % ("voz" if por_voz else "toque"))
                time.sleep(0.7)
            descansar(a)
        certos, texto, _ = rodada(a, "sem ghost", TODOS, antes=antes, depois=lambda n, r: {"voltou": capsula(a)})
        return julgar(certos, "microfone aberto depois de fechar em todas; fechou por toque %(toque)d e por voz %(voz)d vezes" % modos + (" (não saiu: " + ", ".join(falhas) + ")" if falhas else "") + "; chamado de novo: " + texto)

    @prova("Chamado pelo nome, com o aplicativo tirado dos recentes, 20 vezes")
    def chamado_fora_dos_recentes(a):
        preparar(a); a.vizinho(); antes = a.pid()
        tarefa = re.search(r"taskId=(\d+): " + re.escape(PACOTE) + "/", a.sh("am", "stack", "list"))
        if not tarefa: raise SemProva("não achei a tarefa do aplicativo nos recentes")
        a.sh("am", "stack", "remove", tarefa[1]); time.sleep(4)
        exigir(PACOTE + "/" not in a.sh("am", "stack", "list"), "a tarefa não saiu dos recentes")
        exigir(a.pid() == antes and a.servico() and a.microfone() == "aberto", "sair dos recentes parou a escuta")
        certos, texto, _ = rodada(a, "fora dos recentes", TODOS); exigir(a.pid() == antes, "o processo foi trocado")
        return julgar(certos, texto + "; mesmo processo do começo ao fim")

    @prova("Chamado pelo nome, tela bloqueada com senha e aparelho em repouso, 20 vezes")
    def chamado_bloqueado(a):
        preparar(a); a.vizinho(); antes, meu, respostas = a.pid(), a.uid(), []; a.sh("locksettings", "set-pin", "1234")
        try:
            a.sh("dumpsys", "battery", "unplug"); a.sh("input", "keyevent", "223"); time.sleep(9)      # a senha entra uns segundos depois de a tela apagar
            exigir(re.search(r"mWakefulness=(Asleep|Dozing)", a.sh("dumpsys", "power")), "a tela não apagou")
            exigir(re.search(r"(?:mIsShowing|showing|isKeyguardShowing|mShowing)=true", a.sh("dumpsys", "window", "policy") + a.sh("dumpsys", "activity", "service", "com.android.systemui/.keyguard.KeyguardService")), "a senha não ficou na frente")
            repouso = a.sh("dumpsys", "deviceidle", "force-idle", "deep").strip()

            def depois(n, r):
                ordem = CHAMADOS[n][3]; som = bool(a.esperar(lambda: [t for t in L.tocando(a.sh("dumpsys", "audio")) or [] if t["uid"] == meu], 6, 0.4))
                if not ordem: return {"respondeu com som": som}
                resposta = a.esperar(lambda: next((t for _, e, t in anotado(a, r["desde"]) if e == "resposta"), None), 25, 0.5); respostas.append(bool(resposta))
                return {"respondeu com som": som, "resposta": (resposta or "")[:90]}
            certos, texto, linhas = rodada(a, "bloqueado", TODOS, depois=depois)
            exigir(re.search(r"mWakefulness=(Asleep|Dozing)", a.sh("dumpsys", "power")), "a tela acendeu no meio da prova"); exigir(a.pid() == antes, "o processo foi trocado")
        finally:
            a.sh("dumpsys", "deviceidle", "unforce"); a.sh("dumpsys", "battery", "reset"); a.sh("input", "keyevent", "224"); a.sh("locksettings", "clear", "--old", "1234"); a.acordar()
        return julgar(certos, texto + "; repouso profundo do Android: %s; respondeu com som em %d; pedido na mesma frase respondido em %d de %d" % (repouso.splitlines()[-1][:60] if repouso else "não informado", sum(bool(x.get("respondeu com som")) for x in linhas), sum(respostas), len(respostas)))

    @prova("Nome gravado pela pessoa: três gravações pela tela e 20 chamados, minimizado")
    def chamado_gravado(a):
        preparar(a, "Elonext, " + GRAVADO)
        a.entrada("--es", "tela", "Nomes que me chamam"); time.sleep(2); a.foto("nomes"); tentativas, fim = 0, None
        while not fim and tentativas < 3:       # a pessoa também pode gravar de novo
            tentativas += 1; a.tocar("Gravar 3 vezes o nome " + GRAVADO)
            a.esperar(lambda: a.microfone() == "fechado", 5, 0.05)
            for n in range(3):      # quem diz a hora de falar é o microfone aberto: ler a tela demora mais que a gravação
                exigir(a.esperar(lambda: a.microfone() == "aberto", 20, 0.05), "a gravação %d não começou" % (n + 1)); tocar(a, "ensino-%d.wav" % n); a.esperar(lambda: a.microfone() == "fechado", 8, 0.05)
            fim = a.achar("Nome gravado", segundos=30); a.foto("gravado-%d" % tentativas)
            if not fim: print("    gravação recusada:", " | ".join(a.textos()), flush=True); a.sh("input", "keyevent", "4"); time.sleep(1); a.entrada("--es", "tela", "Nomes que me chamam"); time.sleep(2)
        exigir(fim, "as três gravações não foram aceitas em 3 tentativas")
        a.tocar("Fechar", "FECHAR", rolar=False); time.sleep(1); a.vizinho()
        exigir(a.esperar(lambda: a.estado()["continua"] and a.microfone() == "aberto", 20), "depois de gravar, a escuta não voltou"); a._sonda("--es", "vigia", "1")
        certos, texto, _ = rodada(a, "gravado", ["gravado-%02d.wav" % n for n in range(VEZES)])
        return julgar(certos, "nome fora da lista dos prontos, gravado pela tela%s; " % ("" if tentativas == 1 else " na %dª tentativa" % tentativas) + texto)

    @prova("Conversa comum perto do celular não o desperta")
    def fala_comum(a):
        preparar(a); a.vizinho(); desde, inicio = agora(a), time.monotonic()
        while time.monotonic() - inicio < 180:
            for n in range(len(COMUNS)): tocar(a, "comum-%d.wav" % n)
        time.sleep(4); minutos = (time.monotonic() - inicio) / 60; falsos = [t for _, e, t in anotado(a, desde) if e == "estado" and t == "conversa aberta"]; saiu = [t for _, e, t in anotado(a, desde) if e in ("ouviu", "resposta")]
        exigir(a.microfone() == "aberto", "a escuta parou durante a conversa"); exigir(not falsos and not saiu, "%d despertares em %.1f minutos de conversa sem o nome; %s" % (len(falsos), minutos, saiu[:3]))
        return "nenhum despertar em %.1f minutos de fala sem o nome, com vozes sintéticas" % minutos
