"""Confere o marcador e escreve o job.json. Uso: job.py conferir | job.py montar APK BADGING SAIDA"""
import hashlib, json, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__)); PACOTE = "tech.elonext.ai.homologacao"


def matriz():
    """Os IDs que o executor sabe rodar, lidos dele mesmo: não há segunda lista para esquecer de atualizar."""
    t = open(os.path.join(AQUI, "DANTE_QA_WORKER.ps1"), encoding="utf-8").read()
    return re.findall(r"^    @\('([A-Z0-9_-]+)', '", t, re.M) + re.findall(r"'([A-Z0-9_]+)'", re.search(r"^\$Medidos = @\((.*)\)", t, re.M)[1])


def marcador(m):
    if not isinstance(m, dict) or set(m) != {"schema", "objetivo", "testIds"} or m["schema"] != 1 or type(m["schema"]) is not int: raise ValueError("marcador: só schema 1, objetivo e testIds")
    if not isinstance(m["objetivo"], str) or not 0 < len(m["objetivo"]) <= 300: raise ValueError("marcador: objetivo vazio ou longo demais")
    ids = m["testIds"]
    if not isinstance(ids, list) or not 0 < len(ids) <= 256 or len(set(map(str, ids))) != len(ids): raise ValueError("marcador: de 1 a 256 IDs, sem repetir")
    fora = [i for i in ids if i not in matriz()]
    if fora: raise ValueError("o executor não conhece: " + ", ".join(map(str, fora)))
    return ids


def montar(ids, apk, badging, env):
    m = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", badging)
    if not m or m[1] != PACOTE: raise ValueError("o APK não é o ELONEXT TESTE")
    return {"schema": 1, "jobId": "%d-%d" % (int(env["GITHUB_RUN_ID"]), int(env["GITHUB_RUN_ATTEMPT"])), "commit": env["GITHUB_SHA"], "package": m[1], "versionName": m[3], "versionCode": int(m[2]), "apkSha256": hashlib.sha256(apk).hexdigest(), "testIds": ids}


if __name__ == "__main__":
    ids = marcador(json.load(open(os.path.join(AQUI, "jobs", "NEXT.json"), encoding="utf-8")))
    if sys.argv[1] == "montar":
        j = montar(ids, open(sys.argv[2], "rb").read(), open(sys.argv[3], encoding="utf-8").read(), os.environ)
        json.dump(j, open(sys.argv[4], "w", encoding="utf-8"), indent=1)
    print("%d IDs conferidos" % len(ids))
