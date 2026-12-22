"""
Automated backend & data-isolation tests for the Appearance & Customization API.
"""
import uuid
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.database import UserAppearanceSetting, SessionLocal, init_db
from backend.email_service import get_last_email_code
from backend.security import clear_rate_limits


@pytest.fixture(autouse=True)
def _reset_limits():
    init_db()
    clear_rate_limits()
    yield
    clear_rate_limits()


def _signup_and_verify(name: str, password: str = "StrongPass!123") -> tuple[TestClient, str, str]:
    client = TestClient(app)
    email = f"theme_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/auth/signup", json={
        "name": name,
        "email": email,
        "password": password,
        "confirm_password": password,
    })
    assert r.status_code == 200, r.text
    code = get_last_email_code(email)
    assert code, f"No OTP captured for {email}"
    csrf = client.get("/api/auth/csrf").json()["csrf_token"]
    vr = client.post("/api/auth/verify-email", json={"email": email, "code": code}, headers={"X-CSRF-Token": csrf})
    assert vr.status_code == 200, vr.text
    csrf = client.get("/api/auth/csrf").json()["csrf_token"]
    return client, vr.json()["user"]["id"], csrf


def test_appearance_endpoints_require_auth():
    client = TestClient(app)
    assert client.get("/api/appearance/settings").status_code == 401
    assert client.put("/api/appearance/settings", json={"theme": "ocean-blue"}).status_code == 401
    assert client.delete("/api/appearance/settings").status_code == 401


def test_appearance_persistence_csrf_validation_and_isolation():
    client_a, uid_a, csrf_a = _signup_and_verify("Theme User A")
    client_b, uid_b, csrf_b = _signup_and_verify("Theme User B")

    # Default: exists=False
    g0 = client_a.get("/api/appearance/settings")
    assert g0.status_code == 200
    assert g0.json()["exists"] is False

    # CSRF enforced on PUT
    assert client_a.put("/api/appearance/settings", json={"theme": "ocean-blue"}).status_code == 403

    # Reject invalid custom hex
    bad_hex = client_a.put(
        "/api/appearance/settings",
        json={"accent": "custom", "customAccent": "#xyz123"},
        headers={"X-CSRF-Token": csrf_a},
    )
    assert bad_hex.status_code == 400

    # Save rich appearance prefs for User A
    payload_a = {
        "theme": "ocean-blue",
        "mode": "dark",
        "accent": "custom",
        "customAccent": "#0ea5e9",
        "plainMode": False,
        "backgroundStyle": "particles",
        "backgroundIntensity": 60,
        "fontSize": "lg",
        "density": "spacious",
        "radius": "pill",
        "bubbleStyle": "outlined",
        "fontFamily": "rounded",
        "voiceAvatar": "planet",
        "voiceBg": "blur",
        "voiceAccentMode": "custom",
        "voiceCustomAccent": "#38bdf8",
    }
    put_a = client_a.put("/api/appearance/settings", json=payload_a, headers={"X-CSRF-Token": csrf_a})
    assert put_a.status_code == 200, put_a.text
    assert put_a.json()["settings"]["theme"] == "ocean-blue"

    # User B must NOT see User A's appearance settings
    g_b = client_b.get("/api/appearance/settings")
    assert g_b.status_code == 200
    assert g_b.json()["exists"] is False

    # User A reloads and gets exact saved settings (cross-device persistence)
    g_a = client_a.get("/api/appearance/settings")
    assert g_a.status_code == 200
    assert g_a.json()["exists"] is True
    assert g_a.json()["settings"]["voiceAvatar"] == "planet"
    assert g_a.json()["settings"]["customAccent"] == "#0ea5e9"

    # Tampered user_id in request body is ignored (strictly scoped to session user)
    client_b.put(
        "/api/appearance/settings",
        json={"theme": "clean-light", "user_id": uid_a},
        headers={"X-CSRF-Token": csrf_b},
    )
    assert client_a.get("/api/appearance/settings").json()["settings"]["theme"] == "ocean-blue"
    assert client_b.get("/api/appearance/settings").json()["settings"]["theme"] == "clean-light"

    # Reset deletes User A row
    assert client_a.delete("/api/appearance/settings", headers={"X-CSRF-Token": csrf_a}).status_code == 200
    assert client_a.get("/api/appearance/settings").json()["exists"] is False

    # Account deletion cascades appearance settings
    client_a.request("DELETE", "/api/account/delete-account", json={"password": "StrongPass!123"}, headers={"X-CSRF-Token": csrf_a})
    client_b.request("DELETE", "/api/account/delete-account", json={"password": "StrongPass!123"}, headers={"X-CSRF-Token": csrf_b})
    with SessionLocal() as db:
        assert db.query(UserAppearanceSetting).filter(UserAppearanceSetting.user_id.in_([uid_a, uid_b])).count() == 0
