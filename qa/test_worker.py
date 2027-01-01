"""O executor contra um ADB simulado: nada daqui é resultado de celular. Uso: python qa/test_worker.py (usa powershell no Windows e pwsh fora dele)."""
import json, os, re, subprocess, sys, tempfile, unittest

AQUI = os.path.dirname(os.path.abspath(__file__)); WORKER = os.path.join(AQUI, "DANTE_QA_WORKER.ps1"); PKG = "tech.elonext.ai.homologacao"
COMMIT = "a" * 40


def adb(args):
    """O celular simulado. O estado fica num arquivo, porque cada chamada é outro processo."""
    arq = os.environ["FAKE_ADB"]; e = json.load(open(arq, encoding="utf-8")); cmd = " ".join(args[2:]); e["chamadas"].append(cmd); diz = ""
    if cmd == "get-state": diz = "device" if e["ligado"] else "error: device offline"
    elif not e["ligado"]: diz = "error: device offline"
    elif "TestProbe" in cmd:
        m = re.search(r"--es fala '(.*?)' --es id (\S+)", cmd)
        if m:
            r = e["respostas"].get(m[1], e["padrao"])
            if "frente" in r: e["frente"] = r["frente"]
            if "volume" in r: e["volume"] = r["volume"]
            if r.get("cai"): e["quedas"] += 1
            if "texto" in r: e["log"].append({"id": m[2], "evento": "resposta", "ms": r.get("ms", 500), "texto": "%s|x|%s" % (r.get("rota", "TOOL"), r["texto"]), **({"confirma": r["confirma"]} if "confirma" in r else {})})
        diz = 'Broadcast completed: result=0, data="%s"' % json.dumps({"versao": 2309, "configurado": e["configurado"], "preparando": False, "quedas": e["quedas"], "central": True})
    elif "logcat" in cmd: diz = "\n".join(json.dumps(x, ensure_ascii=False) for x in e["log"])
    elif "am start" in cmd: e["frente"] = PKG
    elif "topResumedActivity" in cmd: diz = "  topResumedActivity=ActivityRecord{1 u0 %s/.Main t1}" % e["frente"]
    elif "mWakefulness" in cmd: diz = "mWakefulness=Awake"
    elif "KeyguardShowing" in cmd: diz = "KeyguardShowing=%s" % str(e["bloqueado"]).lower()
    elif "volume --stream 3 --get" in cmd: diz = "volume is %d in range [0..15]" % e["volume"]
    elif "volume --stream 3 --set" in cmd: e["volume"] = int(cmd.split()[-1])
    elif "dumpsys package" in cmd: diz = "versionCode=%d minSdk=26\n%s" % (e["versao"], e["permissoes"])
    elif "meminfo" in cmd: diz = "TOTAL PSS: %d" % (e["mib"] * 1024)
    elif "pidof" in cmd: diz = "4321"
    elif "uiautomator" in cmd: diz = '<node text="Continuar sem conectar" bounds="[0,0][10,10]" />'
    elif "input tap" in cmd: e["configurado"] = True
    json.dump(e, open(arq, "w", encoding="utf-8")); sys.stdout.reconfigure(encoding="utf-8"); print(diz)


class Worker(unittest.TestCase):
    def rodar(self, ids, job=None, **estado):
        d = tempfile.mkdtemp(); arq = os.path.join(d, "fake.json"); man = os.path.join(d, "job.json"); res = os.path.join(d, "saida", "r.json")
        base = dict(ligado=True, respostas={}, padrao={"texto": "não sei"}, log=[], chamadas=[], frente="com.miui.home", volume=7, quedas=0, configurado=True, bloqueado=False, versao=2309, permissoes="", mib=450)
        json.dump({**base, **estado}, open(arq, "w", encoding="utf-8"))
        json.dump({"schema": 1, "jobId": "123-1", "commit": COMMIT, "package": PKG, "versionName": "x", "versionCode": 2309, "apkSha256": "b" * 64, "testIds": ids, **(job or {})}, open(man, "w"))
        if os.name == "nt": falso = os.path.join(d, "adb.cmd"); open(falso, "w").write('@"%s" "%s" adb %%*\n' % (sys.executable, os.path.abspath(__file__)))
        else: falso = os.path.join(d, "adb"); open(falso, "w").write('#!/bin/sh\nexec "%s" "%s" adb "$@"\n' % (sys.executable, os.path.abspath(__file__))); os.chmod(falso, 0o755)
        p = subprocess.run([os.environ.get("PWSH") or ("powershell" if os.name == "nt" else "pwsh"), "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", WORKER, "-JobManifest", man, "-ResultPath", res, "-AdbPath", falso, "-DeviceSerial", "FAKE1"],
                           env={**os.environ, "FAKE_ADB": arq, "DANTE_QA_ESPERA": "0.02"}, capture_output=True, text=True, timeout=170)
        self.estado = json.load(open(arq, encoding="utf-8")); self.saida = p.stdout + p.stderr; self.codigo = p.returncode
        if not os.path.exists(res): return None
        r = json.load(open(res, encoding="utf-8")); self.bruto = open(res, encoding="utf-8").read(); self.assertFalse(os.path.exists(res + ".parte"))
        self.assertEqual([r["schema"], r["jobId"], r["commit"], r["package"], r["versionCode"]], [1, "123-1", COMMIT, PKG, 2309]); self.assertEqual([t["id"] for t in r["tests"]], ids, self.saida)
        for t in r["tests"]:
            self.assertIn(t["status"], ("APROVADO", "REPROVADO", "PARCIAL", "PENDENTE", "BLOQUEADO", "NAO_APLICAVEL")); self.assertLessEqual(set(t), {"id", "status", "reasonCode", "expectedCode", "observedCode"})
            for c in ("reasonCode", "expectedCode", "observedCode"): self.assertRegex(t.get(c, "X"), r"^[A-Z0-9_]{1,32}$")
        return {t["id"]: (t["status"], t["reasonCode"], t.get("observedCode")) for t in r["tests"]}

    def test_rodada_mista(self):
        r = self.rodar(["E18", "E26", "E25", "Q19", "E46", "O21", "QA_L07", "QA_L08", "E35", "P03", "QA_PERM", "QA_CRASH", "ZZ9"], respostas={
            "quanto e 25 mais 17": {"texto": "É 42."}, "e multiplica esse resultado por 3": {"texto": "126"}, "traduz boa noite para espanhol": {"texto": "¡Buenas noches!", "rota": "GENERATIVE", "ms": 4000},
            "traduz merci para portugues": {"texto": "Segundo a Wikipédia, Merci é um chocolate"}, "traduz bom dia para ingles": {"texto": "Conecte à NEXUS em Ajustes"},
            "resuma em uma frase: Maria comprou tres livros e doou dois.": {"texto": "Posso pesquisar?", "confirma": "ONLINE"}, "abre mensagens": {"texto": "Abrindo", "frente": "com.android.mms"},
            "aumenta o volume que eu nao estou ouvindo": {"texto": "Aumentei", "volume": 3}, "abre a camera, alias, a calculadora": {"texto": "Abrindo", "frente": "com.android.camera"}, "explique a frase abra a calculadora sem abrir a calculadora": {"texto": "É um pedido para abrir"}})
        self.assertEqual(r, {"E18": ("APROVADO", "MATCH", "LAT_LT_1S"), "E26": ("APROVADO", "MATCH", "LAT_3_8S"), "E25": ("REPROVADO", "ROUTE_WRONG", "ROUTE_WIKIPEDIA"), "Q19": ("BLOQUEADO", "NEXUS_NOT_CONNECTED", "ROUTE_TOOL"),
            "E46": ("PARCIAL", "CONFIRM_ASKED", "ASK_ONLINE"), "O21": ("APROVADO", "MATCH", "LAT_LT_1S"), "QA_L07": ("APROVADO", "MATCH", "LAT_LT_1S"), "QA_L08": ("REPROVADO", "WRONG_APP", "OTHER_APP"), "E35": ("PARCIAL", "NEEDS_HUMAN_REVIEW", "LAT_LT_1S"),
            "P03": ("REPROVADO", "PSS_OVER_LIMIT", "PSS_401_500"), "QA_PERM": ("APROVADO", "MATCH", None), "QA_CRASH": ("APROVADO", "MATCH", None), "ZZ9": ("BLOQUEADO", "WORKER_OUTDATED", None)}, self.saida)
        self.assertEqual(self.estado["volume"], 7)   # devolvido
        self.assertNotIn("Wikip", self.bruto); self.assertNotRegex(" ".join(self.estado["chamadas"]), r"\b(install|uninstall|pm clear|force-stop|settings put|reboot)\b")

    def test_acao_que_ninguem_pediu_queda_e_silencio(self):
        r = self.rodar(["E34", "E43", "E19", "QA_CRASH", "QA_PERM", "P03"], mib=380, permissoes="android.permission.SEND_SMS: granted=true", configurado=False, respostas={
            "nao abra a calculadora. responda apenas NAO": {"texto": "NÃO", "frente": "com.miui.calculator"}, "qnt e 6 vezes 7": {"cai": True}, "quanto e 25 mais 17": {"cai": False}})
        self.assertEqual(r, {"E34": ("REPROVADO", "UNEXPECTED_ACTION", "OTHER_APP"), "E43": ("PENDENTE", "NO_ANSWER", "TIMEOUT"), "E19": ("PENDENTE", "CONTEXT_NOT_PROVEN", None), "QA_CRASH": ("REPROVADO", "APP_CRASHED", None),
            "QA_PERM": ("REPROVADO", "FORBIDDEN_PERMISSION", None), "P03": ("PARCIAL", "SHORT_SAMPLE", "PSS_LE_400")}, self.saida)

    def test_nao_toca_no_celular_ocupado_bloqueado_desligado_ou_com_outra_versao(self):
        for estado, motivo in (({"frente": "tech.elonext.ai"}, "DEVICE_BUSY"), ({"bloqueado": True}, "SCREEN_LOCKED"), ({"ligado": False}, "DEVICE_OFFLINE"), ({"versao": 2308}, "VERSION_MISMATCH")):
            self.assertEqual(self.rodar(["E43"], **estado), {"E43": ("BLOQUEADO", motivo, None)}, self.saida)
            self.assertNotRegex(" ".join(self.estado["chamadas"]), r"am start|TestProbe|input |--set")

    def test_job_estranho_e_recusado_sem_tocar_no_celular(self):
        for job in ({"package": "tech.elonext.ai"}, {"commit": "x"}, {"schema": 2}, {"testIds": ["E43", "E43"]}, {"testIds": ["E43; rm -rf /"]}, {"jobId": "1"}, {"testIds": []}):
            self.assertIsNone(self.rodar(["E43"], job)); self.assertEqual(self.codigo, 2, self.saida); self.assertEqual(self.estado["chamadas"], [])


if __name__ == "__main__":
    if sys.argv[1:2] == ["adb"]: adb(sys.argv[2:])
    else: unittest.main(warnings="ignore")
