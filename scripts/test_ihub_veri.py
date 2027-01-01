"""python -m unittest discover -s scripts -p "test_*.py" (Docker gerekmez)."""
import os
import tempfile
import unittest
from unittest import mock

import ihub_veri as V


class VeriTest(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        os.mkdir(os.path.join(self.t.name, "backend"))
        self.dosya = os.path.join(self.t.name, "v.dump")
        self.cagri = []
        for p in (mock.patch.object(V, "KOK", self.t.name), mock.patch.object(V, "docker", self.docker)):
            p.start()
            self.addCleanup(p.stop)
        self.cikti, self.boz = b"PGDMP...", ""

    def docker(self, *arg, girdi=None, cikti=None):
        metin = " ".join(arg)
        self.cagri.append(metin)
        if self.boz and self.boz in metin:
            raise V.Hata("bozuk")
        if "pg_dump" in arg:
            cikti.write(self.cikti)
        return ""

    def test_yedek(self):
        V.yedek(self.dosya)
        self.cikti = b"hata"
        with self.assertRaises(V.Hata):
            V.yedek(self.dosya)
        with open(self.dosya, "rb") as f:
            self.assertEqual(f.read(), b"PGDMP...")
        self.assertEqual(os.listdir(self.t.name).count("v.dump.yeni"), 0)

    def test_bozuk_yedek_canli_veriye_dokunmaz(self):
        V.yedek(self.dosya)
        self.boz = "pg_restore"
        with self.assertRaises(V.Hata):
            V.geri_yukle(self.dosya, True)
        self.assertFalse([c for c in self.cagri if "rename" in c or " stop " in c])

    def test_adlar_tek_islemde_degisir(self):
        V.yedek(self.dosya)
        self.boz = '_ihub_yeni" rename'
        with self.assertRaises(V.Hata):
            V.geri_yukle(self.dosya, True)
        self.assertRegex(self.cagri[-2], r'begin; alter .*stocktrack_onceki_.*; alter .*rename to "stocktrack"; commit')
        self.assertTrue(self.cagri[-1].endswith("start api"))

    def test_onaysiz_ve_replikada_calismaz(self):
        with self.assertRaises(V.Hata):
            V.geri_yukle(self.dosya, False)
        with open(os.path.join(self.t.name, "backend", ".env"), "w") as f:
            f.write("SYNC_ROLE=replica\n")
        with self.assertRaises(V.Hata):
            V.geri_yukle(self.dosya, True)
        self.assertEqual(self.cagri, [])


if __name__ == "__main__":
    unittest.main()
