"""O APK-base e o completo nunca se confundem: só passa por completo o que traz cada modelo do próprio catálogo, byte a byte."""
import hashlib, json, os, sys, tempfile, unittest, zipfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "release"))
from completar import FABRICA, OPCIONAIS, catalogo, conferir

DADO = b"modelo"
MODELOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "release", "modelos")


class Completar(unittest.TestCase):
    def apk(s, modelos):
        f = tempfile.NamedTemporaryFile(suffix=".zip", delete=False); f.close(); s.addCleanup(os.remove, f.name)
        cat = {"models": [{"id": i, "files": [{"path": "a.onnx", "sha256": hashlib.sha256(DADO).hexdigest(), "sizeBytes": len(DADO)}]} for i in FABRICA + OPCIONAIS]}
        with zipfile.ZipFile(f.name, "w") as z:
            z.writestr("assets/models.json", json.dumps(cat))
            for i, b in modelos.items(): z.writestr(f"assets/modelos/{i}.d/a.onnx", b)
        return f.name

    def test_o_apk_base_nao_passa_por_completo(s): s.assertEqual(len(conferir(s.apk({}))), len(FABRICA))
    def test_completo_so_com_todos_os_modelos_certos(s):
        s.assertEqual(conferir(s.apk({i: DADO for i in FABRICA})), [])
        e = conferir(s.apk({i: DADO if i != FABRICA[1] else b"outro" for i in FABRICA})); s.assertEqual(len(e), 1); s.assertIn("não confere", e[0]); s.assertIn(FABRICA[1], e[0])
    def test_o_leve_nao_passa_pelo_que_traz_tudo(s):
        leve = s.apk({i: DADO for i in FABRICA}); s.assertEqual(len(conferir(leve, tudo=True)), len(OPCIONAIS)); s.assertEqual(conferir(s.apk({i: DADO for i in FABRICA + OPCIONAIS}), tudo=True), [])
    def test_todo_modelo_de_fabrica_pode_ser_refeito(s):
        """Modelo sem endereço e sem receita só existiria no celular do dono."""
        todos = catalogo(); sys.path.insert(0, MODELOS); import refazer
        for i in FABRICA + OPCIONAIS:
            m = todos[i]; de = dict((refazer.OUVIR, refazer.FALAR)).get(i)
            for f in refazer.arquivos(todos[de] if de else m): o = f.get("original", f); s.assertTrue(o.get("url", "").startswith("https://") and len(o["sha256"]) == 64, i); s.assertFalse("original" in f and "url" in f, i)
        s.assertEqual(OPCIONAIS, [refazer.OUVIR[0]]); s.assertIn(refazer.FALAR[0], FABRICA)
    def test_o_que_e_lido_de_dentro_vem_dentro(s):
        """Lido do APK (direct) e fora dele seria um recurso que nunca funciona."""
        for i, m in catalogo().items():
            if m.get("direct"): s.assertIn(i, FABRICA)


if __name__ == "__main__": unittest.main()
