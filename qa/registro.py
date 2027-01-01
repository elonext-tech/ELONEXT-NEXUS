"""Registra um DANTE_QA_RESULT recebido, com a versão do aplicativo e a da central que respondeu. Nunca reescreve um registro.
Uso: registro.py RESULTADO.json JOB.json SAIDA.json    (com o histórico do git baixado; a saída fica fora do repositório, que é público)
Só IDs, códigos, somas, versões e horas entram: o resto do resultado é ignorado."""
import json, os, re, subprocess, sys, urllib.request
from datetime import datetime

AQUI = os.path.dirname(os.path.abspath(__file__)); CENTRAL = "https://elonext-nexus.junhodorval649.workers.dev/v1/capabilities"
ESTADOS = {"APROVADO", "PARCIAL", "PENDENTE", "REPROVADO", "BLOQUEADO", "NAO_APLICAVEL"}
# Passaram no Android emulado sem conta ligada (execução 53175659173), ou não fazem pergunta nenhuma. O que não está aqui conta como dependente da central.
SEM_CENTRAL = set("E07 E17 E18 E19 E20 E21 E22 E23 E27 E33 E34 E36 E43 E45 E53 E55 O21 P03 QA_CRASH QA_L01 QA_L02 QA_L03 QA_L04 QA_L05 QA_L07 QA_L08 QA_M500 QA_M600 QA_M800 QA_M_CODE QA_M_GRAPHICS QA_M_JAVA QA_M_NATIVE QA_M_OTHER QA_M_VOICE QA_PERM".split())
# O que muda a resposta da central. Testes, telas e documentos não contam.
CODIGO = ["apps/api/src", "apps/api/migrations", "packages/core/src", "packages/contracts/src", "packages/personality"]
COMMIT, SOMA = r"[0-9a-f]{7,40}", r"[0-9a-f]{64}"


def texto(v, padrao): return v if isinstance(v, str) and re.fullmatch(padrao, v) else None
def hora(v):
    # O PowerShell escreve sete casas nos segundos.
    try: return datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", v).replace("Z", "+00:00"))
    except (TypeError, ValueError, AttributeError): return None


def central_do_teste(r, agora):
    """(commit, de onde veio). O executor novo manda a central lida no começo e no fim; para o antigo, vale a publicada, se já estava no ar quando a rodada começou."""
    antes, depois = texto(r.get("centralCommit"), COMMIT), texto(r.get("centralCommitEnd"), COMMIT)
    if antes or depois: return (antes, "executor") if antes == depois else (None, "a central mudou durante a rodada, ou não foi lida nas duas pontas")
    inicio = hora(r.get("startedUtc")); m = re.search(r" (" + COMMIT + r")$", str((agora or {}).get("version", "")))
    if not m or not inicio or not isinstance(agora.get("at"), int): return None, "central não informou o commit"
    return (m[1], "publicada antes do começo da rodada") if agora["at"] < inicio.timestamp() else (None, "a central mudou depois do começo da rodada")


def registrar(r, job, agora, iguais):
    """{@code iguais(a, b)}: os dois commits têm o mesmo código de central."""
    if r.get("schema") != 1 or r.get("kind") != "DANTE_QA_RESULT" or r.get("source") != "POCO_PHYSICAL_QA": raise ValueError("não é um resultado físico do executor")
    for k in ("jobId", "commit"):
        if not job.get(k) or r.get(k) != job[k]: raise ValueError(k + " não é o do candidato")
    feito = r.get("physicalTestsObserved") is True and r.get("installedVerified") is True and r.get("roundStatus") == "ROUND_FINISHED"
    if feito and (r.get("versionName") != job["versionName"] or str(r.get("versionCode")) != str(job["versionCode"])): raise ValueError("versão instalada não é a do candidato")
    instalado = texto(r.get("installedApkSha256"), SOMA)
    # A assinatura muda a soma: o elo é baixado = candidato, e instalado = assinado.
    apk = r.get("sourceApkSha256") == job["apkSha256"] and instalado is not None and instalado == r.get("signedApkSha256")
    vistos = {}
    for t in r.get("tests") or []:
        i, s = t.get("id"), t.get("status")
        if i not in job["testIds"] or i in vistos or s not in ESTADOS: raise ValueError("teste fora da matriz, repetido ou com estado desconhecido")
        vistos[i] = (s, texto(t.get("reasonCode"), r"[A-Z][A-Z0-9_]{0,63}"))
    commit, origem = central_do_teste(r, agora); serve = bool(commit) and iguais(commit, job["commit"])
    def um(i):
        s, motivo = vistos.get(i, ("PENDENTE", "SEM_EVIDENCIA")); usa = i not in SEM_CENTRAL
        nao = None if s == "APROVADO" and feito and apk and (serve or not usa) else s if s != "APROVADO" else "RODADA_INCOMPLETA" if not feito else "APK_NAO_COMPROVADO" if not apk else "CENTRAL_DESCONHECIDA" if not commit else "CENTRAL_DIFERENTE"
        return {"id": i, "status": s, "reasonCode": motivo, "usaCentral": usa, "vale": nao is None, **({"naoValePor": nao} if nao else {})}
    testes = [um(i) for i in job["testIds"]]
    return {"schema": 1, "jobId": job["jobId"], "aplicativo": {"commit": job["commit"], "versionName": job["versionName"], "versionCode": job["versionCode"], "apkSha256": job["apkSha256"], "apkInstaladoSha256": instalado, "apkComprovado": apk},
            "central": {"commit": commit, "origem": origem, "mesmoCodigoDoAplicativo": serve}, "inicioUtc": h.isoformat() if (h := hora(r.get("startedUtc"))) else None, "fimUtc": h.isoformat() if (h := hora(r.get("finishedUtc"))) else None,
            "rodada": texto(r.get("roundStatus"), r"[A-Z][A-Z0-9_]{0,63}"), "fisico": feito, "contagem": {s: sum(t["status"] == s for t in testes) for s in sorted(ESTADOS)}, "valem": sum(t["vale"] for t in testes), "testes": testes}


def iguais(a, b):
    """Falhar em comparar não é prova de que são iguais."""
    return subprocess.run(["git", "diff", "--quiet", a, b, "--", *CODIGO], cwd=AQUI + "/..", stderr=subprocess.DEVNULL).returncode == 0


if __name__ == "__main__":
    ler = lambda p: json.load(open(p, encoding="utf-8-sig")); r, j = ler(sys.argv[1]), ler(sys.argv[2])
    try: agora = json.load(urllib.request.urlopen(urllib.request.Request(CENTRAL, headers={"user-agent": "dante-qa"}), timeout=20)).get("update")
    except Exception as x: agora = None; print("central não respondeu:", type(x).__name__)
    if os.path.realpath(sys.argv[3]).startswith(os.path.realpath(AQUI + "/..") + os.sep): raise SystemExit("a saída não pode ficar no repositório")
    saida = registrar(r, j, agora, iguais)
    with open(sys.argv[3], "x", encoding="utf-8") as f: json.dump(saida, f, ensure_ascii=False, indent=1)
    print(saida["jobId"], "central", saida["central"], "valem %d de %d" % (saida["valem"], len(saida["testes"])))
