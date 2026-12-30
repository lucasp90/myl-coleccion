import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from build_catalog import local_number, loose_key, mylcl_number, mylcl_total, name_keys, normalize_key, series


class KeysTest(unittest.TestCase):
    def test_normalize_key_saca_acentos_y_signos(self):
        self.assertEqual(normalize_key("¡Montaña Sagrada!"), "montana sagrada")

    def test_loose_key_descarta_letras_acentuadas(self):
        self.assertEqual(loose_key("Montaña"), "montaa")

    def test_name_keys_ignora_texturizada_y_romanos_con_ele(self):
        self.assertTrue(name_keys("Ramses ll Carta Texturizada") & name_keys("Ramses II"))


class CodesTest(unittest.TestCase):
    def test_series(self):
        self.assertEqual(series("AES-002-334"), "AES")
        self.assertEqual(series("SCLPB4 - 01/80"), "SCLPB4")
        self.assertEqual(series("EDICION LIMITADA JO #14134"), "EDICION LIMITADA JO")

    def test_mylcl_number(self):
        self.assertEqual(mylcl_number("HD-022-236"), ("022", ""))
        self.assertEqual(mylcl_number("APB5 25-25C"), ("25", "C"))
        self.assertEqual(mylcl_number("EDICION LIMITADA JO #14134"), (None, ""))

    def test_mylcl_total(self):
        self.assertEqual(mylcl_total("LPB45-037/367 UR"), 367)
        self.assertIsNone(mylcl_total("Promo-PE-018"))

    def test_local_number(self):
        self.assertEqual(local_number("S01"), (1, ""))
        self.assertEqual(local_number("15A"), (15, "A"))
        self.assertEqual(local_number(""), (None, ""))


if __name__ == "__main__":
    unittest.main()
