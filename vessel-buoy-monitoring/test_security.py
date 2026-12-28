"""Other websites open in the same browser must not be able to use this server."""
import unittest

from fastapi.testclient import TestClient

from app import GRAPHICS_DIR, app


class OtherWebsites(unittest.TestCase):
    client = TestClient(app, base_url="http://127.0.0.1:8000")

    def test_token_file_cannot_be_loaded_by_another_site(self):
        secret = GRAPHICS_DIR / "att-config.js"
        if made := not secret.exists():
            secret.write_text('window.ATT = {"token": "test"};\n')
        try:
            r = self.client.get("/att-config.js")
            self.assertEqual(r.status_code, 200)  # our own page still gets it
            self.assertEqual(r.headers.get("cross-origin-resource-policy"), "same-origin")
        finally:
            if made:
                secret.unlink()

    def test_unknown_host_is_refused(self):
        # DNS rebinding: another site points its own name at 127.0.0.1
        self.assertEqual(self.client.get("/replay.html", headers={"Host": "evil.example"}).status_code, 400)
        self.assertEqual(self.client.get("/replay.html", headers={"Host": "localhost:8000"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
