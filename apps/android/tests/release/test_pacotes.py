import contextlib, hashlib, io, json, os, sys, tempfile, unittest, zipfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "release"))
import completar, pacotes


class Pacotes(unittest.TestCase):
    def setUp(s):
        s.t = tempfile.TemporaryDirectory(); s.addCleanup(s.t.cleanup); d = s.t.name; s.dado = b"modelo" * 5000
        os.makedirs(d + "/m/parakeet-v3-compacto.d"); Path(d, "m/parakeet-v3-compacto.d/a.onnx").write_bytes(s.dado)
        s.catalogo = d + "/models.json"; s.antes, pacotes.CATALOGO = pacotes.CATALOGO, s.catalogo; s.addCleanup(lambda: setattr(pacotes, "CATALOGO", s.antes))
        Path(s.catalogo).write_text(json.dumps({"models": [{"id": "parakeet-v3-compacto", "files": [{"path": "a.onnx", "sha256": hashlib.sha256(s.dado).hexdigest(), "sizeBytes": len(s.dado)}]}]}))

    def roda(s, saida, **o):
        with contextlib.redirect_stdout(io.StringIO()): pacotes.main(s.t.name + "/m", s.t.name + saida, **o)

    def test_o_mesmo_pacote_sai_igual_e_o_catalogo_guarda_a_soma(s):
        s.roda("/1", fixar=True); s.roda("/2")
        a, b = (Path(s.t.name, str(i), "voz-sem-internet.zip").read_bytes() for i in (1, 2)); s.assertEqual(a, b)
        p = json.loads(Path(s.catalogo).read_text())["models"][0]["pack"]; s.assertEqual(p, {"name": "voz-sem-internet", "sizeBytes": len(a), "sha256": hashlib.sha256(a).hexdigest()})
        with zipfile.ZipFile(io.BytesIO(a)) as z: s.assertEqual(z.read("a.onnx"), s.dado)

    def test_arquivo_trocado_nao_vira_pacote(s):
        Path(s.t.name, "m/parakeet-v3-compacto.d/a.onnx").write_bytes(s.dado + b"x")
        with s.assertRaises(SystemExit): s.roda("/1", fixar=True)

    def test_o_que_sobrou_dos_pacotes_e_so_para_versoes_antigas(s):
        """O aplicativo não baixa mais nada; os pacotes ficam na central para quem ainda está nas versões que baixavam."""
        s.assertEqual({i for i, m in completar.catalogo().items() if "pack" in m}, set(pacotes.PACOTES)); s.assertNotIn("parakeet-v3-compacto", completar.FABRICA)

if __name__ == "__main__": unittest.main()
