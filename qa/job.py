"""Confere o marcador e escreve o job.json que o DANTE-QA-AUTO-LOCAL.ps1 lê.
Uso: job.py conferir | job.py montar CANDIDATO.apk TESTES.apk BADGING_CANDIDATO BADGING_TESTES SAIDA"""
import hashlib, json, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__)); PACOTE = "tech.elonext.ai.homologacao"
TESTES = os.path.join(AQUI, "..", "apps", "android", "app", "src", "androidTest", "java", "tech", "elonext", "ai", "homologacao", "qa")


def matriz():
    """Os IDs que o APK de testes traz, lidos dele mesmo: não há segunda lista para esquecer de atualizar."""
    return [i for f in sorted(os.listdir(TESTES)) for i in re.findall(r"@Test public void qa_([A-Z][A-Z0-9_]{0,31})\(", open(os.path.join(TESTES, f), encoding="utf-8").read())]


def marcador(m):
    if not isinstance(m, dict) or set(m) != {"schema", "objetivo", "testIds"} or m["schema"] != 1 or type(m["schema"]) is not int: raise ValueError("marcador: só schema 1, objetivo e testIds")
    if not isinstance(m["objetivo"], str) or not 0 < len(m["objetivo"]) <= 300: raise ValueError("marcador: objetivo vazio ou longo demais")
    ids, tem = m["testIds"], matriz()
    if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids) or not 0 < len(ids) <= 256 or len(set(ids)) != len(ids): raise ValueError("marcador: de 1 a 256 IDs, sem repetir")
    # O script roda o pacote de testes inteiro e recusa a rodada se aparecer um ID que o job.json não anunciou.
    if set(ids) != set(tem): raise ValueError("marcador e testes não batem: " + ", ".join(sorted(set(ids) ^ set(tem))))
    return ids


def pacote(badging, esperado):
    m = re.search(r"(?m)^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'", badging)
    if not m or m[1] != esperado: raise ValueError("o APK não é " + esperado + ", ou saiu sem versão")
    return m


def montar(ids, apk, testes, badging, badging_testes, env):
    m = pacote(badging, PACOTE); pacote(badging_testes, PACOTE + ".test"); soma = lambda b: hashlib.sha256(b).hexdigest()
    return {"schema": 1, "jobId": "%d-%d" % (int(env["GITHUB_RUN_ID"]), int(env["GITHUB_RUN_ATTEMPT"])), "commit": env["GITHUB_SHA"], "package": m[1], "testPackage": PACOTE + ".test",
            "versionName": m[3], "versionCode": int(m[2]), "apkSha256": soma(apk), "testApkSha256": soma(testes), "testIds": ids}


if __name__ == "__main__":
    ids = marcador(json.load(open(os.path.join(AQUI, "jobs", "NEXT.json"), encoding="utf-8")))
    if sys.argv[1] == "montar":
        b = [open(x, "rb").read() for x in sys.argv[2:4]]; t = [open(x, encoding="utf-8").read() for x in sys.argv[4:6]]
        json.dump(montar(ids, *b, *t, os.environ), open(sys.argv[6], "w", encoding="utf-8"), indent=1)
    print("%d IDs conferidos" % len(ids))
