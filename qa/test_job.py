import json, os, unittest, job

ENV = {"GITHUB_RUN_ID": "77", "GITHUB_RUN_ATTEMPT": "2", "GITHUB_SHA": "c" * 40}
BADGING = "package: name='%s' versionCode='2310' versionName='0.23.10-homologacao' x"; TESTES = "package: name='" + job.PACOTE + ".test' versionCode='1' versionName='1' x"


class Job(unittest.TestCase):
    def setUp(self): self.certo = {"schema": 1, "objetivo": "x", "testIds": job.matriz()}
    def test_marcador_do_repositorio_vale(self): self.assertTrue(job.marcador(json.load(open(os.path.join(job.AQUI, "jobs", "NEXT.json"), encoding="utf-8"))))
    def test_matriz_sem_repetidos(self): m = job.matriz(); self.assertGreater(len(m), 30); self.assertEqual(len(set(m)), len(m))

    def test_marcador_estranho_para(self):
        ids = self.certo["testIds"]
        for x in ({"testIds": []}, {"testIds": ids + ids[:1]}, {"testIds": ids[1:]}, {"testIds": ids + ["NAO_EXISTE"]}, {"testIds": [["E43"]]}, {"schema": True}, {"comando": "x"}, {"objetivo": ""}):
            with self.assertRaises(ValueError): job.marcador({**self.certo, **x})

    def test_fila(self):
        fila = json.load(open(os.path.join(job.AQUI, "fila.json"), encoding="utf-8")); self.assertEqual(len({x["id"] for x in fila}), len(fila)); quem = ("QA", "DESENVOLVIMENTO", "PR58", "NOTEBOOK", "PROPRIETARIO")
        for x in fila:
            self.assertEqual(set(x), {"id", "jobId", "commit", "versionCode", "de", "para", "tarefa", "estado"}); self.assertRegex(x["id"], "^" + x["jobId"] + "/[A-Z0-9_]+$"); self.assertRegex(x["jobId"], r"^\d+-\d+$")
            self.assertRegex(x["commit"], "^[0-9a-f]{40}$"); self.assertIs(type(x["versionCode"]), int); self.assertIn(x["de"], quem); self.assertIn(x["para"], quem); self.assertIn(x["estado"], ("ABERTA", "EM_CURSO", "FEITA"))

    def test_job(self):
        j = job.montar(["E43"], b"apk", b"testes", BADGING % job.PACOTE, TESTES, ENV)
        self.assertEqual([j["jobId"], j["commit"], j["versionCode"], j["versionName"], j["testPackage"]], ["77-2", "c" * 40, 2310, "0.23.10-homologacao", job.PACOTE + ".test"])
        self.assertNotEqual(j["apkSha256"], j["testApkSha256"]); self.assertRegex(j["testApkSha256"], "^[0-9a-f]{64}$")
        for a, t in ((BADGING % "tech.elonext.ai", TESTES), (BADGING % job.PACOTE, TESTES.replace("versionCode='1'", "versionCode=''"))):
            with self.assertRaises(ValueError): job.montar(["E43"], b"", b"", a, t, ENV)


if __name__ == "__main__": unittest.main()
