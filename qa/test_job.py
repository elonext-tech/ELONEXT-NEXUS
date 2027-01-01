import json, os, unittest, job

CERTO = {"schema": 1, "objetivo": "x", "testIds": ["E43", "P03"]}; ENV = {"GITHUB_RUN_ID": "77", "GITHUB_RUN_ATTEMPT": "2", "GITHUB_SHA": "c" * 40}
BADGING = "package: name='%s' versionCode='2309' versionName='0.23.9-homologacao' x"


class Job(unittest.TestCase):
    def test_marcador_do_repositorio_vale(self): self.assertTrue(job.marcador(json.load(open(os.path.join(job.AQUI, "jobs", "NEXT.json"), encoding="utf-8"))))
    def test_matriz_sem_repetidos(self): m = job.matriz(); self.assertGreater(len(m), 30); self.assertEqual(len(set(m)), len(m))

    def test_marcador_estranho_para(self):
        for x in ({"testIds": []}, {"testIds": ["E43", "E43"]}, {"testIds": ["NAO_EXISTE"]}, {"testIds": [["E43"]]}, {"schema": True}, {"comando": "x"}, {"objetivo": ""}):
            with self.assertRaises(ValueError): job.marcador({**CERTO, **x})

    def test_job(self):
        j = job.montar(["E43"], b"apk", BADGING % job.PACOTE, ENV)
        self.assertEqual([j["jobId"], j["commit"], j["versionCode"], j["versionName"], len(j["apkSha256"])], ["77-2", "c" * 40, 2309, "0.23.9-homologacao", 64])
        with self.assertRaises(ValueError): job.montar(["E43"], b"", BADGING % "tech.elonext.ai", ENV)


if __name__ == "__main__": unittest.main()
