#!/usr/bin/env python3
"""Publica os pacotes opcionais de voz, dentro do GitHub Actions. Uso: pacotes-de-voz.py SERVIDOR PASTA

Só sai o arquivo com a soma de pacotes-de-voz.json, a mesma que o aplicativo confere depois de baixar. Pacote que já está no ar não é enviado de
novo; envio interrompido recomeça. Não há segredo: o Actions emite uma credencial de curta duração, renovada durante o envio.
"""
import json, os, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from entregar import PARTE, credencial, sha

PAUSA = 0.25    # a central aceita 300 pedidos por minuto de cada endereço
VALE = 180      # segundos com a mesma credencial


class Recusa(Exception):
    def __init__(self, codigo, texto): super().__init__(f"A central recusou ({codigo}): {texto}"); self.codigo, self.texto = codigo, texto


class Central:
    def __init__(self, servidor, credencial=credencial, dorme=time.sleep):
        self.servidor, self.credencial, self.dorme, self.quando, self.quem = servidor, credencial, dorme, None, None

    def pede(self, caminho, metodo, corpo, tipo="application/json"):
        for vez in range(8):
            if self.quando is None or time.monotonic() - self.quando > VALE: self.quem, self.quando = self.credencial(self.servidor), time.monotonic()
            self.dorme(PAUSA)
            r = urllib.request.Request(self.servidor + caminho, corpo, {"content-type": tipo, "user-agent": "elonext-release", "authorization": "Bearer " + self.quem, **({"x-sha256": sha(corpo)} if metodo == "PUT" else {})}, method=metodo)
            espera = min(60, 2 ** vez)
            try:
                with urllib.request.urlopen(r, timeout=120) as x: return json.load(x)
            except urllib.error.HTTPError as x:
                texto = x.read().decode(errors="replace")[:500]
                if x.code == 429: espera = min(120, int(x.headers.get("retry-after") or 60))
                novo = x.code == 401 and vez < 4   # o Actions começa antes de a central nova entrar no ar, e a antiga pode não conhecer este fluxo
                if novo: espera, self.quando = 60, None
                if not novo and x.code != 429 and x.code < 500 or vez == 7: raise Recusa(x.code, texto)
            except OSError:
                if vez == 7: raise
            self.dorme(espera)


def publicar(central, pacote, arquivo, canal):
    with open(arquivo, "rb") as f: dado = f.read()
    if len(dado) != pacote["size"] or sha(dado) != pacote["sha256"]: raise SystemExit(f"{arquivo} não é o do catálogo")
    partes = [dado[i:i + PARTE] for i in range(0, len(dado), PARTE)]
    try: r = central.pede("/v1/publisher/packs", "POST", json.dumps({**pacote, "channel": canal, "hashes": [sha(p) for p in partes]}).encode())
    except Recusa as x:
        # Sem espaço também é 409, e aí o pacote não está no ar.
        try: motivo = json.dumps(json.loads(x.texto), ensure_ascii=False)
        except ValueError: motivo = ""
        if x.codigo != 409 or "Já existe uma versão igual ou mais nova" not in motivo: raise
        print(f"{pacote['name']} {pacote['version']}: nada a enviar no canal {canal}, a versão já está lá"); return False
    aqui, tem = "/v1/publisher/packs/" + r["id"], set(r["have"])
    for i, p in enumerate(partes):
        if i not in tem: central.pede(f"{aqui}?part={i}", "PUT", p, "application/octet-stream")
    antes = -1
    while True:
        c = central.pede(aqui, "POST", b'{"action":"verify"}')
        if c["done"]: break
        if c["checked"] <= antes: raise SystemExit(f"{pacote['name']}: a conferência parou em {antes} bytes")
        antes = c["checked"]
    try: central.pede(aqui, "POST", b'{"action":"publish"}')
    except Recusa as x:
        if x.codigo != 409 or "Já existe uma versão igual ou mais nova" not in x.texto: raise   # a resposta se perdeu e a repetição achou o próprio pacote no ar
    print(f"{pacote['name']} {pacote['version']}: publicado no canal {canal}, {len(partes) - len(tem)} de {len(partes)} pedaços enviados, SHA-256 {pacote['sha256']}"); return True


def main():
    servidor, pasta = sys.argv[1:]
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "pacotes-de-voz.json"), encoding="utf-8") as f: lista = json.load(f)
    central = Central(servidor)
    for p in lista: publicar(central, p, os.path.join(pasta, p["name"] + ".zip"), "stable")


if __name__ == "__main__": main()
